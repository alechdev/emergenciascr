import { db } from "@emergenciascr/db/index";
import { stations } from "@emergenciascr/db/schema";
import { eq } from "drizzle-orm";

export async function getSitemapStations() {
  return await db
    .select({
      name: stations.name
    })
    .from(stations)
    .where(eq(stations.isOperative, true))
    .orderBy(stations.name);
}
