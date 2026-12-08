/**
 * THE SPRING PLOT: the email guild, played against the village's real comms
 * setup. Its state is the comms checklist (springModel.ts); its buttons are
 * the routes Comms Settings uses (SpringPackets.tsx). The guide in the dock
 * speaks in fixed lines chosen by that state, so it needs no AI key and can
 * never say something the checklist does not.
 */
import { useState } from "react";
import type { DomainPanel, SettingsPayload } from "@/components/admin/comms/commsSettingsApi";
import ForestScene from "./ForestScene";
import SpringPacket from "./SpringPackets";
import type { SeedState } from "./setupGameApi";
import { commsIsOn, springBeats, springJournal, stoneWeather, type BeatId } from "./springModel";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

const ACCOUNT_KEY = "setup-game:resend-account";

function readTick(): boolean {
  try {
    return window.localStorage.getItem(ACCOUNT_KEY) === "yes";
  } catch {
    return false;
  }
}

export interface SpringProps {
  comms: SettingsPayload | null;
  domain: DomainPanel | null;
  seeds: Record<string, SeedState>;
  village: string;
  guide: string;
  phase: "before-launch" | "after-launch";
  setComms: (p: SettingsPayload) => void;
  setDomain: (d: DomainPanel | null) => void;
}

const say = (m: MessageDescriptor): string => i18n._(m);

function lines(current: BeatId | "done", comms: SettingsPayload | null, storm: boolean, phase: SpringProps["phase"]): string[] {
  switch (current) {
    case "account": {
      return [
        say(msg({ message: "First the village needs its own post office. Resend carries your village's email.", context: "Spring plot, the guide's lines at the account step" })),
        say(msg({ message: "I can't open accounts for you, so this one's yours. It takes about two minutes.", context: "Spring plot, the guide's lines at the account step" })),
      ];
    }
    case "key": {
      return comms && !comms.secretsKeySet
        ? [
            say(msg({ message: "The root cellar has no lock yet, so nothing can be planted in it.", context: "Spring plot, the guide's lines at the key step" })),
            say(msg({ message: "Whoever runs your hosting sets its lock. Then we carry on from here.", context: "Spring plot, the guide's lines at the key step" })),
          ]
        : [
            say(msg({ message: "Now one key. Paste it at the cellar door below, never into a chat.", context: "Spring plot, the guide's lines at the key step" })),
            say(msg({ message: "With full access, this screen adds your domain and connects delivery reports for you.", context: "Spring plot, the guide's lines at the key step" })),
          ];
    }
    case "stones": {
      if (!comms?.settings.domain) {
        return [
          say(msg({ message: "Next, a few small stones so the internet trusts mail from your village.", context: "Spring plot, the guide's lines at the DNS stones step" })),
          say(msg({ message: "Which web address do your letters come from?", context: "Spring plot, the guide's lines at the DNS stones step" })),
        ];
      }
      return storm
        ? [
            say(msg({ message: "A storm came through. DNS changes can take a few hours.", context: "Spring plot, the guide's lines at the DNS stones step" })),
            say(msg({ message: "Come back later, or check the sky now. Everything you planted stays planted.", context: "Spring plot, the guide's lines at the DNS stones step" })),
          ]
        : [say(msg({ message: "Lay each stone where your web address lives, then check the sky.", context: "Spring plot, the guide's lines at the DNS stones step" }))];
    }
    case "reports":
      return [say(msg({ message: "Now let Resend tell the village what became of each letter. One press does it.", context: "Spring plot, the guide's line at the delivery reports step" }))];
    case "sign":
      return [say(msg({ message: "Your letters need a signature: the name and address they come from, and the postal address their footer carries.", context: "Spring plot, the guide's line at the signature step" }))];
    case "nursery": {
      return comms?.testEmail && !comms.testEmail.delivered
        ? [
            say(msg({ message: "The test letter is out. I'm watching for Resend's delivery report.", context: "Spring plot, the guide's lines at the test letter step" })),
            say(msg({ message: "When it says delivered, the bees come.", context: "Spring plot, the guide's lines at the test letter step" })),
          ]
        : [
            say(msg({ message: "Time for the nursery. Send one test letter to yourself.", context: "Spring plot, the guide's lines at the test letter step" })),
            say(msg({ message: "When Resend reports it delivered, the bees visit, and we know the spring really works.", context: "Spring plot, the guide's lines at the test letter step" })),
          ];
    }
    case "transplant": {
      return phase === "before-launch"
        ? [
            say(msg({ message: "The post office is ready. Opening it is a keystone, so read the packet slowly.", context: "Spring plot, the guide's lines at the open-the-post-office step" })),
            say(msg({ message: "Before launch, any founder can do this alone.", context: "Spring plot, the guide's lines at the open-the-post-office step" })),
          ]
        : [say(msg({ message: "The post office is ready. Opening it is a keystone, so read the packet slowly.", context: "Spring plot, the guide's lines at the open-the-post-office step" }))];
    }
    case "trade": {
      return comms?.settings.keyRights === "full"
        ? [
            say(msg({ message: "Resend says the key in the cellar can run your whole account. The village only needs to send.", context: "Spring plot, the guide's lines at the trade-the-key step" })),
            say(msg({ message: "Trade it for a key that can only send, and only from your domain.", context: "Spring plot, the guide's lines at the trade-the-key step" })),
          ]
        : [
            say(msg({ message: "One last planting. The key you planted for the setup can do far more than send.", context: "Spring plot, the guide's lines at the trade-the-key step" })),
            say(msg({ message: "Check it first. If it can only send already, you are done.", context: "Spring plot, the guide's lines at the trade-the-key step" })),
          ];
    }
    case "done": {
      return [
        say(msg({ message: "Water runs. The spring is established, and the bees keep visiting.", context: "Spring plot, the guide's lines once the spring runs" })),
        say(msg({ message: "If a check ever fails, it shows up here as something to tend.", context: "Spring plot, the guide's lines once the spring runs" })),
      ];
    }
  }
}

export default function SpringPlot(props: SpringProps) {
  const { t } = useLingui();
  const { comms, domain, seeds, guide, phase } = props;
  const [ticked, setTicked] = useState(readTick);
  const [revisit, setRevisit] = useState<BeatId | null>(null);
  const { beats, current } = springBeats(comms, { account: ticked });
  const weather = stoneWeather(comms, domain);
  const done = (id: BeatId) => !!beats.find((b) => b.id === id)?.done;
  const verified = done("stones");
  const scene = {
    account: done("account"),
    keyed: done("key"),
    stones: verified ? 4 : weather.total ? Math.round((weather.seen / weather.total) * 4) : 0,
    storm: weather.storm,
    nursery: current === "nursery" || (current === "transplant" && !commsIsOn(comms)),
    bees: done("nursery"),
    flowing: current === "done",
    busy: current === "stones" || current === "transplant",
    stake: "ops@",
  };
  const shown: BeatId | "done" = revisit ?? current;
  const journal = springJournal(comms);
  const fmt = (ms: number) => new Date(ms).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const badges: Array<[string, boolean]> = [
    [t({ message: "Stones laid", context: "Spring plot, badge for the DNS stones" }), verified],
    [t({ message: "Reports flowing", context: "Spring plot, badge for delivery reports" }), done("reports")],
    [t({ message: "Letters signed", context: "Spring plot, badge for the sender signature" }), done("sign")],
    [t({ message: "Bees came", context: "Spring plot, badge for the delivered test letter" }), done("nursery")],
    [t({ message: "Spring runs", context: "Spring plot, badge once the whole spring runs" }), current === "done"],
  ];
  const webAddress = comms?.settings.domain || t({ message: "your web address", context: "Spring plot, stand-in for the domain before one is chosen" });
  const keyName = "resend_api_key"; // i18n-ok: the name of a stored secret, the same in every language
  const secretName = "resend_webhook_secret"; // i18n-ok: the name of a stored secret, the same in every language
  const seen = weather.seen;
  const total = weather.total;
  return (
    <div className="sg-grid">
      <div className="sg-scenecol">
        <div className="sg-frame">
          <ForestScene s={scene} />
          <div className="sg-coords">
            <span><Trans context="SpringPlot, span">{webAddress} · water layer</Trans></span>
            <span>{props.village}</span>
          </div>
        </div>
        <div className="sg-weather sg-wood" aria-live="polite">
          {weather.storm ? (
            <>
              <p><Trans context="SpringPlot, p">A storm came through. Come back in a few hours.</Trans></p>
              <small>
                {total
                  ? <Trans context="SpringPlot, small">DNS: {seen} of {total} records seen. Press Check the sky to look again.</Trans>
                  : <Trans context="SpringPlot, small, before the records are counted">DNS: {seen} of the records seen. Press Check the sky to look again.</Trans>}
              </small>
            </>
          ) : done("nursery") ? (
            <>
              <p><Trans context="SpringPlot, p">Clear skies. Bees about.</Trans></p>
              <small><Trans context="SpringPlot, small">The latest test letter was reported delivered.</Trans></small>
            </>
          ) : (
            <>
              <p><Trans context="SpringPlot, p">Clear skies.</Trans></p>
              <small>{new Date().toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small>
            </>
          )}
        </div>
        <ol className="sg-track" aria-label={t({ message: "Plantings in this plot", context: "SpringPlot, aria-label" })}>
          {beats.map((b) => (
            <li key={b.id} className={[b.done ? "done" : "", shown === b.id ? "now" : "", b.keystone ? "key" : ""].join(" ")}>
              <button type="button" disabled={!b.done} aria-current={current === b.id ? "step" : undefined} onClick={() => setRevisit(b.id)}>
                <b>{b.n}</b>
                {b.short}
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div className="sg-desk">
        <div className="sg-dock sg-wood">
          <div className="sg-dock-head">
            <div className="sg-av" aria-hidden="true" />
            <div>
              <div className="nm">{guide}</div>
              <div className="rl"><Trans context="SpringPlot, div">your village guide · advisor dock</Trans></div>
            </div>
            <span className="pill">{phase === "before-launch" ? t({ message: "before launch", context: "Spring plot, pill: the village has not launched" }) : t({ message: "after launch", context: "Spring plot, pill: the village has launched" })}</span>
          </div>
          <div className="sg-dock-body" aria-live="polite">
            {(revisit ? [t({ message: "That planting is done. Here is what it grants and how to undo it.", context: "Spring plot, the guide's line when a finished step is revisited" })] : lines(current, comms, weather.storm, phase)).map((l) => (
              <p key={l}>{l}</p>
            ))}
          </div>
        </div>
        <SpringPacket
          beat={shown}
          revisit={!!revisit}
          comms={comms}
          domain={domain}
          seeds={seeds}
          village={props.village}
          phase={phase}
          accountTicked={ticked}
          onAccount={() => {
            try {
              window.localStorage.setItem(ACCOUNT_KEY, "yes");
            } catch {
              /* the tick lives for this visit only */
            }
            setTicked(true);
          }}
          setComms={props.setComms}
          setDomain={props.setDomain}
          onBack={() => setRevisit(null)}
        />
        <div className="sg-side">
          <div className="sg-card">
            <h3><Trans context="SpringPlot, h3">Root cellar</Trans></h3>
            <ul className="sg-cellar">
              <li>
                {keyName}{comms?.key.configured ? ` ····${comms.key.last4 ?? ""}` : ""}
                <span>{comms?.key.configured ? (comms.key.source === "env" ? t({ message: "Planted on the hosting service", context: "Spring plot, root cellar: the key is set on the hosting service" }) : t({ message: "Planted", context: "Spring plot, root cellar: a value is planted" })) : t({ message: "Not planted yet", context: "Spring plot, root cellar: nothing is planted" })}</span>
              </li>
              <li>
                {secretName}
                <span>{comms?.webhook.configured ? t({ message: "Planted", context: "Spring plot, root cellar: a value is planted" }) : t({ message: "Not planted yet", context: "Spring plot, root cellar: nothing is planted" })}</span>
              </li>
              <li className="hint"><Trans context="SpringPlot, li">Nothing comes back out of the cellar. The game sees names and the last four only.</Trans></li>
            </ul>
          </div>
          <div className="sg-card">
            <h3><Trans context="SpringPlot, h3">Forest journal</Trans></h3>
            <ul className="sg-journal">
              {journal.length ? (
                journal.map((j) => (
                  <li key={`${j.at}-${j.text}`}>
                    <time>{fmt(j.at)}</time>
                    <span>{j.text}</span>
                  </li>
                ))
              ) : (
                <li>
                  <span className="sg-why"><Trans context="SpringPlot, span">Nothing planted yet.</Trans></span>
                </li>
              )}
            </ul>
          </div>
        </div>
        <div className="sg-card">
          <h3><Trans context="SpringPlot, h3">What you've grown</Trans></h3>
          <div className="sg-badges">
            {badges.map(([label, got]) => (
              <span key={label} className={`sg-badge${got ? " got" : ""}`}>
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
