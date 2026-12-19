import { db } from "@emergenciascr/db/index";
import {
  cantons,
  districts,
  incidents,
  incidentStories,
  incidentTypes,
  provinces,
  stations
} from "@emergenciascr/db/schema";
import { desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

const specificIncidentTypes = alias(incidentTypes, "sitemap_specific_incident_types");

export async function getSitemapStations() {
  return await db
    .select({
      name: stations.name
    })
    .from(stations)
    .where(eq(stations.isOperative, true))
    .orderBy(stations.name);
}

/**
 * Returns incidents that have a published editorial story so only news-backed incidents
 * are included in `/sitemap.xml` (matching the robots `index, follow` gate on detail pages).
 */
export async function getSitemapPublishedStoryIncidents() {
  return await db
    .select({
      id: incidents.id,
      incidentTimestamp: incidents.incidentTimestamp,
      importantDetails: incidents.importantDetails,
      incidentTypeName: incidentTypes.name,
      specificIncidentTypeName: specificIncidentTypes.name,
      districtName: districts.name,
      cantonName: cantons.name,
      provinceName: provinces.name,
      storyUpdatedAt: incidentStories.updatedAt
    })
    .from(incidentStories)
    .innerJoin(incidents, eq(incidentStories.incidentId, incidents.id))
    .leftJoin(incidentTypes, eq(incidents.incidentCode, incidentTypes.incidentCode))
    .leftJoin(
      specificIncidentTypes,
      eq(incidents.specificIncidentCode, specificIncidentTypes.incidentCode)
    )
    .leftJoin(districts, eq(incidents.districtId, districts.id))
    .leftJoin(cantons, eq(incidents.cantonId, cantons.id))
    .leftJoin(provinces, eq(incidents.provinceId, provinces.id))
    .where(eq(incidentStories.status, "published"))
    .orderBy(desc(incidentStories.updatedAt));
}
