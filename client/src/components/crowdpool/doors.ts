/**
 * THE DOORS INTO CROWDPOOLING (MEMBER-9; Q25 and R27: a lot-taking co-founder is the village's Founding Seeder;
 * research REC-02).
 *
 * With the crowdpool module on, the Portal's "Becoming a Founding Seeder" and "A home here" reasons, and the /roles
 * seeder tile, lead to /crowdpool. With it off, every door is exactly what it was. The rules live beside the entrance's
 * own (shared/entrance.ts), which every page has already loaded: a file for them alone was 245 bytes and a request.
 */
export { CROWDPOOL_HOME, CROWDPOOL_REASONS, crowdpoolIsOn, portalDestination } from "@shared/entrance";
