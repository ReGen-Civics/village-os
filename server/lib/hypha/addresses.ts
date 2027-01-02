/** The contracts of Hypha's that this village asks, read at each use so a changed setting needs no restart. */
import { stringVar } from "../variables";

export const hyphaAddresses = () => ({
  proposals: stringVar("hypha.proposals_address"),
  spaceFactory: stringVar("hypha.space_factory_address"),
  tokenFactory: stringVar("hypha.token_factory_address"),
});
