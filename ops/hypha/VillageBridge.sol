// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// The four calls this contract makes, and the only ones it can make.
interface IVillageToken {
    function mint(address to, uint256 amount) external;
    function burn(uint256 amount) external;
    function balanceOf(address holder) external view returns (uint256);
    function totalSupply() external view returns (uint256);
}

/**
 * VILLAGE BRIDGE: makes on the chain what a member moved out of their village.
 *
 * IT HAS HAD NO OUTSIDE REVIEW. Read ops/hypha/README.md before you deploy it.
 *
 * One contract serves one token. The token gives it the right to mint, and that
 * right is wider than this contract's use of it, so everything here is a limit:
 *
 *   one key, one job   the operator can make a numbered move and write a seal.
 *                      It can change nothing, burn nothing and call nothing else
 *   once               each move number is made once, ever
 *   a cap              in any stretch of time as long as the period, wherever it
 *                      starts, never more than the cap is made. Zero is nothing
 *   a brake            any one steward pauses it, alone and at once
 *   many hands         everything that loosens a limit, the unpause included,
 *                      takes `threshold` stewards, each in their own transaction
 *
 * It holds no money, takes no ether, has no owner, cannot be upgraded and has no
 * way to call an address or a function of anybody's choosing. It never touches a
 * balance that is not its own. Whoever controls the token can end all of it at
 * any time by taking the minting right away.
 */
contract VillageBridge {
    /// What the stewards can change, each by `threshold` approvals.
    enum Change {
        Unpause, // value: 0
        SetCap, // value: the new cap, in the token's smallest unit
        SetOperator, // value: the new operator's address
        AddSteward, // value: their address
        RemoveSteward, // value: their address
        SetThreshold // value: how many approvals a change takes
    }

    /// The period is counted in quarters, so what was used comes back in steps.
    uint256 private constant QUARTERS = 4;
    uint256 public constant MAX_STEWARDS = 20;

    // Kept in storage and not as immutables, so the code on the chain is the same
    // bytes for every village and can be checked against one published hash.
    IVillageToken public token;
    uint256 public period;

    address public operator;
    uint256 public mintCapPerPeriod;
    uint256 public threshold;
    bool public paused;

    address[] private _stewards;
    mapping(address => bool) public isSteward;

    /// Goes up with every change that is made. Approvals belong to one round, so
    /// none of them outlives the stewards and the limits it was given under.
    uint256 public round;
    mapping(bytes32 => uint256) private _approvals;
    mapping(bytes32 => mapping(address => bool)) private _approvedBy;

    mapping(uint256 => bool) public moveDone;
    mapping(uint256 => bytes32) public sealOf;
    /// Made in each quarter of a period, by the quarter's own number.
    mapping(uint256 => uint256) private _madeIn;

    event MoveMinted(uint256 indexed moveNo, address indexed to, uint256 amount);
    event ReturnedBurned(address indexed by, uint256 amount);
    event Sealed(uint256 indexed moon, bytes32 root);
    event Paused(address indexed by);
    event Approved(uint256 indexed round, Change indexed change, uint256 value, address indexed by, uint256 approvals);
    event ApprovalWithdrawn(uint256 indexed round, Change indexed change, uint256 value, address indexed by);
    event Changed(uint256 indexed round, Change indexed change, uint256 value);

    error NotOperator();
    error NotSteward();
    error IsPaused();
    error NotPaused();
    error BadAddress();
    error BadAmount();
    error BadThreshold();
    error BadPeriod();
    error BadStewards();
    error BadSeal();
    error MoveAlreadyMade(uint256 moveNo);
    error OverCap(uint256 asked, uint256 left);
    error AlreadySealed(uint256 moon);
    error WrongRound(uint256 current);
    error AlreadyApproved();
    error NotApproved();
    error TokenDidNotObey();

    constructor(
        address token_,
        address operator_,
        address[] memory stewards_,
        uint256 threshold_,
        uint256 mintCapPerPeriod_,
        uint256 period_
    ) {
        if (token_.code.length == 0) revert BadAddress();
        if (period_ < 1 hours || period_ > 366 days || period_ % QUARTERS != 0) revert BadPeriod();
        if (stewards_.length == 0 || stewards_.length > MAX_STEWARDS) revert BadStewards();
        if (threshold_ == 0 || threshold_ > stewards_.length) revert BadThreshold();

        token = IVillageToken(token_);
        period = period_;
        mintCapPerPeriod = mintCapPerPeriod_;
        threshold = threshold_;
        for (uint256 i = 0; i < stewards_.length; i++) _addSteward(stewards_[i]);
        _setOperator(operator_);
    }

    modifier onlySteward() {
        if (!isSteward[msg.sender]) revert NotSteward();
        _;
    }

    modifier onlyOperator() {
        if (msg.sender != operator) revert NotOperator();
        if (paused) revert IsPaused();
        _;
    }

    // ── The operator ───────────────────────────────────────────────────────

    /// Make one numbered move. The number is spent before the token is called,
    /// and the whole call fails unless the token made exactly this.
    function mintMove(uint256 moveNo, address to, uint256 amount) external onlyOperator {
        if (to == address(0) || to == address(this) || to == address(token)) revert BadAddress();
        if (amount == 0) revert BadAmount();
        if (moveDone[moveNo]) revert MoveAlreadyMade(moveNo);
        uint256 left = capLeft();
        if (amount > left) revert OverCap(amount, left);

        moveDone[moveNo] = true;
        _madeIn[_quarter()] += amount;

        uint256 supply = token.totalSupply();
        uint256 held = token.balanceOf(to);
        token.mint(to, amount);
        if (token.totalSupply() != supply + amount || token.balanceOf(to) != held + amount) revert TokenDidNotObey();
        emit MoveMinted(moveNo, to, amount);
    }

    /// Write the root of a finished moon's books. Once for each moon.
    function seal(uint256 moon, bytes32 root) external onlyOperator {
        if (root == bytes32(0)) revert BadSeal();
        if (sealOf[moon] != bytes32(0)) revert AlreadySealed(moon);
        sealOf[moon] = root;
        emit Sealed(moon, root);
    }

    // ── One steward ────────────────────────────────────────────────────────

    /// Stop the operator. One steward is enough.
    function pause() external onlySteward {
        if (paused) revert IsPaused();
        paused = true;
        emit Paused(msg.sender);
    }

    /// Burn tokens somebody sent to this contract. Only ever its own balance.
    function burnReturned(uint256 amount) external onlySteward {
        if (amount == 0) revert BadAmount();
        uint256 supply = token.totalSupply();
        uint256 held = token.balanceOf(address(this));
        if (amount > held) revert BadAmount();
        token.burn(amount);
        if (token.totalSupply() != supply - amount || token.balanceOf(address(this)) != held - amount) revert TokenDidNotObey();
        emit ReturnedBurned(msg.sender, amount);
    }

    // ── Enough stewards ────────────────────────────────────────────────────

    /**
     * Approve one change. The approval that reaches `threshold` makes it.
     *
     * `round_` is the round the steward read. An approval that arrives after
     * something else has changed is refused, so nobody approves a change to a
     * bridge they were not looking at.
     */
    function approve(Change change, uint256 value, uint256 round_) external onlySteward {
        if (round_ != round) revert WrongRound(round);
        _check(change, value);
        bytes32 id = _id(change, value);
        if (_approvedBy[id][msg.sender]) revert AlreadyApproved();
        _approvedBy[id][msg.sender] = true;
        uint256 count = ++_approvals[id];
        emit Approved(round_, change, value, msg.sender, count);
        if (count < threshold) return;

        round = round_ + 1;
        if (change == Change.Unpause) paused = false;
        else if (change == Change.SetCap) mintCapPerPeriod = value;
        else if (change == Change.SetOperator) _setOperator(address(uint160(value)));
        else if (change == Change.AddSteward) _addSteward(address(uint160(value)));
        else if (change == Change.RemoveSteward) _removeSteward(address(uint160(value)));
        else threshold = value;
        emit Changed(round_, change, value);
    }

    /// Take your own approval back while the change is still waiting.
    function withdrawApproval(Change change, uint256 value, uint256 round_) external onlySteward {
        if (round_ != round) revert WrongRound(round);
        bytes32 id = _id(change, value);
        if (!_approvedBy[id][msg.sender]) revert NotApproved();
        _approvedBy[id][msg.sender] = false;
        _approvals[id] -= 1;
        emit ApprovalWithdrawn(round_, change, value, msg.sender);
    }

    // ── What anybody can read ──────────────────────────────────────────────

    function stewards() external view returns (address[] memory) {
        return _stewards;
    }

    function approvalsOf(Change change, uint256 value) external view returns (uint256) {
        return _approvals[_id(change, value)];
    }

    /**
     * What the operator may still make right now.
     *
     * It counts this quarter and the four before it. Any stretch as long as the
     * period touches at most five quarters, so no stretch can hold more than the
     * cap: making all of it as one period ends and all of it again as the next
     * begins is refused. An amount is free again after at most a period and a quarter.
     */
    function capLeft() public view returns (uint256) {
        uint256 quarter = _quarter();
        uint256 used;
        for (uint256 i = 0; i <= QUARTERS && i <= quarter; i++) used += _madeIn[quarter - i];
        return used >= mintCapPerPeriod ? 0 : mintCapPerPeriod - used;
    }

    // ── Inside ─────────────────────────────────────────────────────────────

    function _quarter() private view returns (uint256) {
        return block.timestamp / (period / QUARTERS);
    }

    function _id(Change change, uint256 value) private view returns (bytes32) {
        return keccak256(abi.encode(round, change, value));
    }

    /// Refuse a change that could never be made at its first approval, not its last.
    function _check(Change change, uint256 value) private view {
        if (change == Change.Unpause) {
            if (!paused) revert NotPaused();
            if (value != 0) revert BadAmount();
        } else if (change == Change.SetThreshold) {
            if (value == 0 || value > _stewards.length) revert BadThreshold();
        } else if (change != Change.SetCap) {
            if (value > type(uint160).max) revert BadAddress();
            address who = address(uint160(value));
            if (change == Change.SetOperator) _checkOperator(who);
            else if (change == Change.AddSteward) _checkNewSteward(who);
            else {
                if (!isSteward[who]) revert NotSteward();
                if (_stewards.length - 1 < threshold) revert BadThreshold();
            }
        }
    }

    function _checkOperator(address who) private view {
        // A stolen operator key must never count as a steward's hand.
        if (who == address(0) || who == address(this) || who == address(token) || isSteward[who]) revert BadAddress();
    }

    function _checkNewSteward(address who) private view {
        if (_stewards.length >= MAX_STEWARDS) revert BadStewards();
        if (who == address(0) || who == address(this) || who == address(token) || who == operator || isSteward[who]) revert BadAddress();
    }

    function _setOperator(address who) private {
        _checkOperator(who);
        operator = who;
    }

    function _addSteward(address who) private {
        _checkNewSteward(who);
        isSteward[who] = true;
        _stewards.push(who);
    }

    function _removeSteward(address who) private {
        isSteward[who] = false;
        uint256 last = _stewards.length - 1;
        for (uint256 i = 0; i <= last; i++) {
            if (_stewards[i] != who) continue;
            _stewards[i] = _stewards[last];
            _stewards.pop();
            return;
        }
    }
}
