-- 0485: whoever holds a token is told before its balances start going to Hypha.
--
-- `hypha_links.home_starts_at` is the moment a token that lives on Hypha starts sending balances on by
-- itself. Choosing that home writes it, some days ahead (`hypha.home_notice_days`), and every holder is
-- told that day. NULL means nobody started it, and then nothing ever goes by itself, so a row that was
-- written before this column stays still until a steward starts it again.
--
-- EXPAND ONLY. One nullable column, which the previous release never reads.

ALTER TABLE `hypha_links` ADD COLUMN `home_starts_at` timestamp NULL;
