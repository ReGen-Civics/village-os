-- THE SMALL PRINT ON A LETTER AN AGENT SCHEDULED (30 Nov 2026; server/lib/comms/agentSent.ts). A letter an agent
-- schedules through the connector keeps its holder's first name here, so the job that posts it later says at each
-- email's foot that an agent sent it on that person's behalf. NULL for a letter a person sent or scheduled.
-- Add only: one nullable column, so the previous release reads and writes comms_letters as before.
ALTER TABLE `comms_letters`
  ADD COLUMN `agent_holder` varchar(120) NULL;
