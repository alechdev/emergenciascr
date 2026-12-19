import { relations, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  bigserial,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

import { timestamptz } from "./timestamptz";

export const stations = pgTable("stations", {
  id: integer().primaryKey(),
  name: text().notNull(),
  stationKey: text().notNull(),
  radioChannel: text(),
  latitude: numeric().notNull(),
  longitude: numeric().notNull(),
  address: text(),
  phoneNumber: text(),
  fax: text(),
  email: text(),
  isOperative: boolean()
});

export const stationsRelations = relations(stations, ({ many }) => ({
  vehicles: many(vehicles),
  vehicleStationHistory: many(vehicleStationHistory),
  dispatchedStations: many(dispatchedStations),
  dispatchedVehicles: many(dispatchedVehicles)
}));

export const vehicles = pgTable(
  "vehicles",
  {
    id: integer().primaryKey(),
    // Not unique: SIGAE moves internal numbers between vehicles, and the stored row of the old
    // holder keeps its number until the next reference sync (or forever, if it was retired).
    internalNumber: text().notNull(),
    plate: text().notNull(),
    stationId: integer()
      .notNull()
      .references(() => stations.id),
    descriptionType: text().notNull(),
    class: text().notNull(),
    descriptionOperationalStatus: text().notNull()
  },
  (table) => [index("vehicles_station_id_idx").on(table.stationId)]
);

/**
 * Where each vehicle was assigned and in what operational state, over time (spec section
 * 5.2). `vehicles` only holds the current values. A row covers consecutive observations of
 * the same station and status: `firstSeenAt` is the first one (not the real assignment
 * date), `lastSeenAt` the latest. Rows are never updated otherwise, nor deleted.
 */
export const vehicleStationHistory = pgTable(
  "vehicle_station_history",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    vehicleId: integer()
      .notNull()
      .references(() => vehicles.id),
    stationId: integer()
      .notNull()
      .references(() => stations.id),
    /** `Des_estado_operativo`; `NULL` while SIGAE never gave one. */
    operationalStatus: text(),
    firstSeenAt: timestamptz().notNull(),
    lastSeenAt: timestamptz().notNull()
  },
  (table) => [
    index("vehicle_station_history_vehicle_last_seen_idx").on(table.vehicleId, table.lastSeenAt)
  ]
);

export const vehicleDisponibility = pgTable("vehicle_disponibility", {
  id: integer().primaryKey(),
  description: text().notNull()
});

export const dispatchedVehicles = pgTable(
  "dispatched_vehicles",
  {
    id: integer().primaryKey(),
    vehicleId: integer().references(() => vehicles.id),
    incidentId: integer()
      .notNull()
      .references(() => incidents.id),
    stationId: integer()
      .notNull()
      .references(() => stations.id),
    /** Unit label from SIGAE, kept for units whose `vehicleId` is unknown. */
    vehicleInternalNumber: text(),
    /** `NULL` when SIGAE has no time yet (its `0001-01-01T00:00:00` placeholder). */
    dispatchedTime: timestamptz(),
    arrivalTime: timestamptz(),
    departureTime: timestamptz(),
    baseReturnTime: timestamptz(),
    attentionOnFoot: boolean().default(false)
  },
  (table) => [
    index("dispatched_vehicles_incident_id_idx").on(table.incidentId),
    index("dispatched_vehicles_station_id_idx").on(table.stationId),
    index("dispatched_vehicles_vehicle_id_idx").on(table.vehicleId)
  ]
);

export const dispatchedStations = pgTable(
  "dispatched_stations",
  {
    id: integer().primaryKey(),
    stationId: integer()
      .notNull()
      .references(() => stations.id),
    incidentId: integer()
      .notNull()
      .references(() => incidents.id),
    serviceTypeId: integer(),
    attentionOnFoot: boolean().notNull()
  },
  (table) => [
    index("dispatched_stations_incident_id_idx").on(table.incidentId),
    index("dispatched_stations_station_id_idx").on(table.stationId)
  ]
);

export const incidentTypes = pgTable("incident_types", {
  id: integer("id").primaryKey(),
  incidentCode: text().notNull().unique(),
  name: text().notNull(),
  parentId: integer("parent_id").references((): AnyPgColumn => incidentTypes.id)
});

/** `observed`: first poll that saw it closed. `estimated`: already closed when first seen. */
export const CLOSED_AT_SOURCES = ["observed", "estimated"] as const;
export type ClosedAtSource = (typeof CLOSED_AT_SOURCES)[number];

/** Where the stored `latitude`/`longitude` came from. `NULL` on legacy rows before this column. */
export const COORDINATES_SOURCES = ["sigae", "photon", "google"] as const;
export type CoordinatesSource = (typeof COORDINATES_SOURCES)[number];

/** Granularity of the stored coordinates. */
export const COORDINATES_PRECISIONS = ["exact", "landmark", "street", "area"] as const;
export type CoordinatesPrecision = (typeof COORDINATES_PRECISIONS)[number];

export const incidents = pgTable(
  "incidents",
  {
    id: integer().primaryKey(),
    incidentCode: text().references(() => incidentTypes.incidentCode),
    specificIncidentCode: text().references(() => incidentTypes.incidentCode),
    dispatchIncidentCode: text().references(() => incidentTypes.incidentCode),
    specificDispatchIncidentCode: text().references(() => incidentTypes.incidentCode),
    EEConsecutive: text().notNull(),
    address: text().notNull(),
    responsibleStation: integer().references(() => stations.id),
    incidentTimestamp: timestamptz().notNull(),
    importantDetails: text().notNull(),
    latitude: numeric().notNull(),
    longitude: numeric().notNull(),
    /** Where `latitude`/`longitude` came from (`sigae` vs. geocoded `photon`/`google`). */
    coordinatesSource: text({ enum: COORDINATES_SOURCES }),
    /** Granularity of `latitude`/`longitude` (`exact` for SIGAE, or geocoder precision). */
    coordinatesPrecision: text({ enum: COORDINATES_PRECISIONS }),
    /** SIGAE sends the coordinates as unknown: `latitude`/`longitude` are the last known ones. */
    coordinatesClearedUpstream: boolean().notNull().default(false),
    provinceId: integer().references(() => provinces.id),
    cantonId: integer().references(() => cantons.id),
    districtId: integer().references(() => districts.id),
    isOpen: boolean().notNull(),
    /** When SIGAE closed it; see `closedAtSource`. Cleared when it reopens. */
    closedAt: timestamptz(),
    closedAtSource: text({ enum: CLOSED_AT_SOURCES }),
    controlledAt: timestamptz(),
    fireUnderControlAt: timestamptz(),
    lossesStoppedAt: timestamptz(),
    allClearAt: timestamptz(),
    modifiedAt: timestamptz().notNull().defaultNow()
  },
  (table) => [
    index("incidents_incident_timestamp_idx").on(table.incidentTimestamp),
    index("incidents_open_idx")
      .on(table.isOpen)
      .where(sql`${table.isOpen} = true`),
    index("incidents_responsible_station_idx").on(table.responsibleStation),
    index("incidents_longitude_idx").on(table.longitude),
    index("incidents_latitude_longitude_idx").on(table.latitude, table.longitude)
  ]
);

export const provinces = pgTable("provinces", {
  id: integer().primaryKey(),
  name: text().notNull(),
  code: text().notNull()
});

export const cantons = pgTable("cantons", {
  id: integer().primaryKey(),
  name: text().notNull(),
  code: text().notNull(),
  provinceId: integer()
    .notNull()
    .references(() => provinces.id)
});

export const districts = pgTable("districts", {
  id: integer().primaryKey(),
  name: text().notNull(),
  code: text().notNull(),
  cantonId: integer()
    .notNull()
    .references(() => cantons.id)
});

export const SIGAE_INCIDENT_ENDPOINTS = [
  "ObtenerBoletaIncidente",
  "ObtenerDetalleEmergencias",
  "ObtenerEstacionesAtiendeIncidente",
  "ObtenerUnidadesDespachadasIncidente"
] as const;
export type SigaeIncidentEndpoint = (typeof SIGAE_INCIDENT_ENDPOINTS)[number];

/**
 * Redacted SIGAE responses for tracked incidents. A row is only added when the payload hash
 * differs from the latest one for the same incident and endpoint. `incidentId` is not a
 * foreign key: the history outlives the incident.
 */
export const sigaeSnapshots = pgTable(
  "sigae_snapshots",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    incidentId: integer().notNull(),
    endpoint: text({ enum: SIGAE_INCIDENT_ENDPOINTS }).notNull(),
    codigo: text(),
    fetchedAt: timestamptz().notNull(),
    payloadHash: text().notNull(),
    payload: jsonb().notNull()
  },
  (table) => [
    index("sigae_snapshots_incident_endpoint_fetched_idx").on(
      table.incidentId,
      table.endpoint,
      table.fetchedAt.desc()
    )
  ]
);

export const CHANGE_ENTITIES = ["incident", "dispatched_vehicle", "dispatched_station"] as const;
export type ChangeEntity = (typeof CHANGE_ENTITIES)[number];

export const CHANGE_KINDS = ["set", "changed", "cleared", "added", "removed"] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

/** Field-level changes to synced data. `field` is `*` for added and removed rows. */
export const incidentChanges = pgTable(
  "incident_changes",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    incidentId: integer().notNull(),
    entity: text({ enum: CHANGE_ENTITIES }).notNull(),
    entityId: integer().notNull(),
    field: text().notNull(),
    kind: text({ enum: CHANGE_KINDS }).notNull(),
    oldValue: jsonb(),
    newValue: jsonb(),
    snapshotIds: bigint({ mode: "number" }).array().notNull().default([]),
    detectedAt: timestamptz().notNull()
  },
  (table) => [
    index("incident_changes_incident_detected_idx").on(table.incidentId, table.detectedAt)
  ]
);

/** Judgments about upstream data (spec section 7). They never change what is stored. */
export const syncAnomalies = pgTable(
  "sync_anomalies",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    incidentId: integer().notNull(),
    entity: text({ enum: CHANGE_ENTITIES }).notNull(),
    entityId: integer(),
    code: text().notNull(),
    details: jsonb(),
    detectedAt: timestamptz().notNull()
  },
  (table) => [
    index("sync_anomalies_incident_idx").on(table.incidentId),
    index("sync_anomalies_code_detected_idx").on(table.code, table.detectedAt)
  ]
);

export const INCIDENT_SYNC_PHASES = ["active", "settling", "done", "deleted", "failed"] as const;
export type IncidentSyncPhase = (typeof INCIDENT_SYNC_PHASES)[number];

export const GEOCODING_RUN_STATUSES = [
  "applied",
  "rejected",
  "fallback",
  "skipped",
  "failed"
] as const;
export type GeocodingRunStatus = (typeof GEOCODING_RUN_STATUSES)[number];

export const GEOCODING_SOURCES = ["photon", "google", "station"] as const;
export type GeocodingSource = (typeof GEOCODING_SOURCES)[number];

export const GEOCODING_PRECISIONS = ["landmark", "street", "area", "station"] as const;
export type GeocodingPrecision = (typeof GEOCODING_PRECISIONS)[number];

/**
 * Audit log of every agentic geocoding attempt for an incident, including the full AI SDK
 * tool-calling step trace so real-world runs can be inspected and improved. `incidentId` is
 * not a foreign key so history outlives deleted incidents.
 */
export const incidentGeocodingRuns = pgTable(
  "incident_geocoding_runs",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    incidentId: integer().notNull(),
    status: text({ enum: GEOCODING_RUN_STATUSES }).notNull(),
    model: text().notNull(),
    addressHash: text().notNull(),
    input: jsonb().notNull(),
    latitude: numeric(),
    longitude: numeric(),
    source: text({ enum: GEOCODING_SOURCES }),
    precision: text({ enum: GEOCODING_PRECISIONS }),
    matchedLabel: text(),
    reasoning: text(),
    rejectionReason: text(),
    error: text(),
    steps: jsonb().notNull().default([]),
    stepCount: integer().notNull().default(0),
    photonCalls: integer().notNull().default(0),
    googleCalls: integer().notNull().default(0),
    offsetCalls: integer().notNull().default(0),
    inputTokens: integer(),
    outputTokens: integer(),
    totalTokens: integer(),
    durationMs: integer().notNull(),
    createdAt: timestamptz().notNull().defaultNow()
  },
  (table) => [
    index("incident_geocoding_runs_incident_created_idx").on(
      table.incidentId,
      table.createdAt.desc()
    ),
    index("incident_geocoding_runs_status_created_idx").on(table.status, table.createdAt.desc())
  ]
);

/**
 * One row per tracked incident: the source of truth for scheduling, so the queues can be
 * rebuilt from it. Not a foreign key, because the row is created before the incident is
 * stored and kept after it is deleted.
 */
export const incidentSyncState = pgTable(
  "incident_sync_state",
  {
    incidentId: integer().primaryKey(),
    phase: text({ enum: INCIDENT_SYNC_PHASES }).notNull(),
    nextPollAt: timestamptz(),
    lastPolledAt: timestamptz(),
    /** First poll that saw it closed upstream. */
    upstreamClosedAt: timestamptz(),
    consecutiveFailures: integer().notNull().default(0),
    /** Consecutive not-found polls. */
    notFoundCount: integer().notNull().default(0),
    /** Consecutive polls with zero units while the database has some. */
    emptyUnitsCount: integer().notNull().default(0),
    lastError: text(),
    firstSeenAt: timestamptz().notNull().defaultNow()
  },
  (table) => [index("incident_sync_state_phase_next_poll_idx").on(table.phase, table.nextPollAt)]
);

export const NEWS_OUTLETS = [
  "crhoy",
  "teletica",
  "nacion",
  "repretel",
  "lateja",
  "diarioextra",
  "observador"
] as const;
export type NewsOutlet = (typeof NEWS_OUTLETS)[number];

export const NEWS_ARTICLE_STATUSES = [
  "prefilter_rejected",
  "pending_gate",
  "gate_rejected",
  "pending_match",
  "matched",
  "unmatched",
  "failed"
] as const;
export type NewsArticleStatus = (typeof NEWS_ARTICLE_STATUSES)[number];

export const NEWS_MATCH_RUN_STATUSES = ["matched", "unmatched", "failed"] as const;
export type NewsMatchRunStatus = (typeof NEWS_MATCH_RUN_STATUSES)[number];

export const INCIDENT_STORY_STATUSES = ["published", "failed"] as const;
export type IncidentStoryStatus = (typeof INCIDENT_STORY_STATUSES)[number];

/**
 * Scraped news articles from Costa Rican outlets, deduped by `canonicalUrl`. Tracks keyword
 * prefiltering, decision-model gating, and incident-matching lifecycle.
 */
export const newsArticles = pgTable(
  "news_articles",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    outlet: text({ enum: NEWS_OUTLETS }).notNull(),
    externalId: text(),
    canonicalUrl: text().notNull().unique(),
    title: text().notNull(),
    excerpt: text(),
    contentText: text().notNull(),
    contentHash: text().notNull(),
    section: text(),
    author: text(),
    imageUrl: text(),
    publishedAt: timestamptz().notNull(),
    modifiedAt: timestamptz(),
    fetchedAt: timestamptz().notNull().defaultNow(),
    keywordHits: text().array().notNull().default([]),
    status: text({ enum: NEWS_ARTICLE_STATUSES }).notNull(),
    gateProbability: doublePrecision(),
    gateCategory: text(),
    gateModel: text(),
    gateCheckedAt: timestamptz(),
    matchAttempts: integer().notNull().default(0),
    lastMatchAttemptAt: timestamptz(),
    lastError: text(),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow()
  },
  (table) => [
    index("news_articles_outlet_published_idx").on(table.outlet, table.publishedAt.desc()),
    index("news_articles_status_updated_idx").on(table.status, table.updatedAt.desc()),
    index("news_articles_published_idx").on(table.publishedAt.desc())
  ]
);

/** Per-outlet polling watermark and health state for the news scraping queue. */
export const newsOutletCursors = pgTable("news_outlet_cursors", {
  outlet: text({ enum: NEWS_OUTLETS }).primaryKey(),
  lastPublishedAt: timestamptz(),
  lastPolledAt: timestamptz(),
  lastSuccessAt: timestamptz(),
  consecutiveFailures: integer().notNull().default(0),
  lastError: text(),
  articlesIngested: integer().notNull().default(0)
});

/**
 * Audit log of every agentic news-to-incident matching run, including the full AI SDK
 * tool-calling step trace so real-world matches can be inspected and improved.
 */
export const newsMatchRuns = pgTable(
  "news_match_runs",
  {
    id: bigserial({ mode: "number" }).primaryKey(),
    articleId: bigint({ mode: "number" })
      .notNull()
      .references(() => newsArticles.id, { onDelete: "cascade" }),
    status: text({ enum: NEWS_MATCH_RUN_STATUSES }).notNull(),
    model: text().notNull(),
    contentHash: text().notNull(),
    matchedIncidentIds: integer().array().notNull().default([]),
    matches: jsonb().notNull().default([]),
    notes: text(),
    error: text(),
    steps: jsonb().notNull().default([]),
    stepCount: integer().notNull().default(0),
    toolCalls: integer().notNull().default(0),
    inputTokens: integer(),
    outputTokens: integer(),
    totalTokens: integer(),
    durationMs: integer().notNull(),
    createdAt: timestamptz().notNull().defaultNow()
  },
  (table) => [
    index("news_match_runs_article_created_idx").on(table.articleId, table.createdAt.desc()),
    index("news_match_runs_status_created_idx").on(table.status, table.createdAt.desc())
  ]
);

/**
 * Many-to-many link between matched news articles and SIGAE incidents. `incidentId` is not a
 * foreign key so links survive incident re-syncs or upstream deletions.
 */
export const incidentNewsArticles = pgTable(
  "incident_news_articles",
  {
    incidentId: integer().notNull(),
    articleId: bigint({ mode: "number" })
      .notNull()
      .references(() => newsArticles.id, { onDelete: "cascade" }),
    confidence: doublePrecision().notNull(),
    reason: text().notNull(),
    matchRunId: bigint({ mode: "number" }).references(() => newsMatchRuns.id, {
      onDelete: "set null"
    }),
    matchedAt: timestamptz().notNull().defaultNow()
  },
  (table) => [
    primaryKey({ columns: [table.incidentId, table.articleId] }),
    index("incident_news_articles_incident_idx").on(table.incidentId),
    index("incident_news_articles_article_idx").on(table.articleId)
  ]
);

/**
 * Synthesized journalistic narrative for a notable SIGAE incident backed by one or more
 * high-confidence linked news articles. Presence of a `published` row gates search-engine
 * indexing and sitemap inclusion.
 */
export const incidentStories = pgTable(
  "incident_stories",
  {
    incidentId: integer().primaryKey(),
    status: text({ enum: INCIDENT_STORY_STATUSES }).notNull(),
    headline: text().notNull(),
    summary: text().notNull(),
    bodyMarkdown: text().notNull().default(""),
    sourceArticleIds: bigint({ mode: "number" }).array().notNull().default([]),
    inputHash: text().notNull(),
    model: text().notNull(),
    inputTokens: integer(),
    outputTokens: integer(),
    totalTokens: integer(),
    durationMs: integer().notNull(),
    error: text(),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow()
  },
  (table) => [index("incident_stories_status_updated_idx").on(table.status, table.updatedAt.desc())]
);

export const provincesRelations = relations(provinces, ({ many }) => ({
  cantons: many(cantons)
}));

export const cantonsRelations = relations(cantons, ({ one, many }) => ({
  districts: many(districts),
  province: one(provinces, {
    fields: [cantons.provinceId],
    references: [provinces.id]
  })
}));

export const districtsRelations = relations(districts, ({ one }) => ({
  canton: one(cantons, {
    fields: [districts.cantonId],
    references: [cantons.id]
  })
}));

export const vehiclesRelations = relations(vehicles, ({ one, many }) => ({
  station: one(stations, {
    fields: [vehicles.stationId],
    references: [stations.id]
  }),
  dispatchedVehicles: many(dispatchedVehicles),
  stationHistory: many(vehicleStationHistory)
}));

export const vehicleStationHistoryRelations = relations(vehicleStationHistory, ({ one }) => ({
  vehicle: one(vehicles, {
    fields: [vehicleStationHistory.vehicleId],
    references: [vehicles.id]
  }),
  station: one(stations, {
    fields: [vehicleStationHistory.stationId],
    references: [stations.id]
  })
}));

export const vehicleDisponibilityRelations = relations(vehicleDisponibility, () => ({}));

export const dispatchedVehiclesRelations = relations(dispatchedVehicles, ({ one }) => ({
  vehicle: one(vehicles, {
    fields: [dispatchedVehicles.vehicleId],
    references: [vehicles.id]
  }),
  incident: one(incidents, {
    fields: [dispatchedVehicles.incidentId],
    references: [incidents.id]
  }),
  station: one(stations, {
    fields: [dispatchedVehicles.stationId],
    references: [stations.id]
  })
}));

export const dispatchedStationsRelations = relations(dispatchedStations, ({ one }) => ({
  station: one(stations, {
    fields: [dispatchedStations.stationId],
    references: [stations.id]
  }),
  incident: one(incidents, {
    fields: [dispatchedStations.incidentId],
    references: [incidents.id]
  })
}));

export const incidentsRelations = relations(incidents, ({ one, many }) => ({
  station: one(stations, {
    fields: [incidents.responsibleStation],
    references: [stations.id]
  }),
  dispatchedVehicles: many(dispatchedVehicles),
  dispatchedStations: many(dispatchedStations),
  /** No foreign key (see `incidentSyncState`); `NULL` for incidents sync-v2 never tracked. */
  syncState: one(incidentSyncState, {
    fields: [incidents.id],
    references: [incidentSyncState.incidentId]
  }),
  incidentType: one(incidentTypes, {
    fields: [incidents.incidentCode],
    references: [incidentTypes.incidentCode]
  }),
  dispatchIncidentType: one(incidentTypes, {
    fields: [incidents.dispatchIncidentCode],
    references: [incidentTypes.incidentCode]
  }),
  specificIncidentType: one(incidentTypes, {
    fields: [incidents.specificIncidentCode],
    references: [incidentTypes.incidentCode]
  }),
  specificDispatchIncidentType: one(incidentTypes, {
    fields: [incidents.specificDispatchIncidentCode],
    references: [incidentTypes.incidentCode]
  }),
  province: one(provinces, {
    fields: [incidents.provinceId],
    references: [provinces.id]
  }),
  canton: one(cantons, {
    fields: [incidents.cantonId],
    references: [cantons.id]
  }),
  district: one(districts, {
    fields: [incidents.districtId],
    references: [districts.id]
  })
}));

export const stationsInsertSchema = createInsertSchema(stations);
export const vehiclesInsertSchema = createInsertSchema(vehicles);
export const vehicleDisponibilityInsertSchema = createInsertSchema(vehicleDisponibility);
export const dispatchedVehiclesInsertSchema = createInsertSchema(dispatchedVehicles);
export const dispatchedStationsInsertSchema = createInsertSchema(dispatchedStations);
export const incidentTypesInsertSchema = createInsertSchema(incidentTypes);
export const incidentsInsertSchema = createInsertSchema(incidents);
export const provincesInsertSchema = createInsertSchema(provinces);
export const cantonsInsertSchema = createInsertSchema(cantons);
export const districtsInsertSchema = createInsertSchema(districts);

export type SigaeSnapshot = typeof sigaeSnapshots.$inferSelect;
export type SigaeSnapshotInsert = typeof sigaeSnapshots.$inferInsert;
export type IncidentChange = typeof incidentChanges.$inferSelect;
export type IncidentChangeInsert = typeof incidentChanges.$inferInsert;
export type SyncAnomaly = typeof syncAnomalies.$inferSelect;
export type SyncAnomalyInsert = typeof syncAnomalies.$inferInsert;
export type IncidentSyncState = typeof incidentSyncState.$inferSelect;
export type IncidentSyncStateInsert = typeof incidentSyncState.$inferInsert;
export const newsArticlesRelations = relations(newsArticles, ({ many }) => ({
  matchRuns: many(newsMatchRuns),
  incidentLinks: many(incidentNewsArticles)
}));

export const newsMatchRunsRelations = relations(newsMatchRuns, ({ one, many }) => ({
  article: one(newsArticles, {
    fields: [newsMatchRuns.articleId],
    references: [newsArticles.id]
  }),
  incidentLinks: many(incidentNewsArticles)
}));

export const incidentNewsArticlesRelations = relations(incidentNewsArticles, ({ one }) => ({
  article: one(newsArticles, {
    fields: [incidentNewsArticles.articleId],
    references: [newsArticles.id]
  }),
  matchRun: one(newsMatchRuns, {
    fields: [incidentNewsArticles.matchRunId],
    references: [newsMatchRuns.id]
  })
}));

export type IncidentGeocodingRun = typeof incidentGeocodingRuns.$inferSelect;
export type IncidentGeocodingRunInsert = typeof incidentGeocodingRuns.$inferInsert;
export type VehicleStationHistory = typeof vehicleStationHistory.$inferSelect;
export type NewsArticle = typeof newsArticles.$inferSelect;
export type NewsArticleInsert = typeof newsArticles.$inferInsert;
export type NewsOutletCursor = typeof newsOutletCursors.$inferSelect;
export type NewsOutletCursorInsert = typeof newsOutletCursors.$inferInsert;
export type NewsMatchRun = typeof newsMatchRuns.$inferSelect;
export type NewsMatchRunInsert = typeof newsMatchRuns.$inferInsert;
export type IncidentNewsArticle = typeof incidentNewsArticles.$inferSelect;
export type IncidentNewsArticleInsert = typeof incidentNewsArticles.$inferInsert;
export type IncidentStory = typeof incidentStories.$inferSelect;
export type IncidentStoryInsert = typeof incidentStories.$inferInsert;
