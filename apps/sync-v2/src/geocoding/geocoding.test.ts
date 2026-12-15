import { describe, expect, it, vi } from "vitest";

import { tryParseAgentOutput } from "@/geocoding/agent";
import { shouldRegeocodeWithDecisionModel } from "@/geocoding/decision";
import {
  applyOffset,
  hashGeocodingInput,
  haversineDistanceMeters,
  isWithinCostaRicaBounds,
  validateResolvedCoordinates
} from "@/geocoding/geo";
import { createMemoryDailyQuotaLimiter } from "@/geocoding/quota";
import { createGeocodingTools, searchGooglePlace, searchPhoton } from "@/geocoding/tools";
import { GEOCODING_USER_AGENT } from "@/geocoding/types";
import {
  hasRealSigaeCoordinates,
  shouldScheduleGeocoding
} from "@/services/incidentGeocode.service";

import type { SyncIncidentOutcome } from "@emergenciascr/sync-domain/pipeline";

describe("geocoding math & guardrails", () => {
  it("applies cardinal and diagonal offsets deterministically", () => {
    const startLat = 9.9333;
    const startLon = -84.0833;

    const north = applyOffset(startLat, startLon, 100, 0);
    expect(north.latitude).toBeGreaterThan(startLat);
    expect(north.longitude).toBe(startLon);
    expect(
      Math.round(haversineDistanceMeters(startLat, startLon, north.latitude, north.longitude))
    ).toBeCloseTo(100, -1);

    const southWest = applyOffset(startLat, startLon, -200, -300);
    expect(southWest.latitude).toBeLessThan(startLat);
    expect(southWest.longitude).toBeLessThan(startLon);
    expect(
      Math.round(
        haversineDistanceMeters(startLat, startLon, southWest.latitude, southWest.longitude)
      )
    ).toBeCloseTo(361, -1);
  });

  it("enforces Costa Rica bounds and max station distance", () => {
    expect(isWithinCostaRicaBounds(9.9333, -84.0833)).toBe(true);
    expect(isWithinCostaRicaBounds(0, 0)).toBe(false);
    expect(isWithinCostaRicaBounds(14.5, -84.0)).toBe(false);

    const valid = validateResolvedCoordinates(
      { latitude: 9.95, longitude: -84.1 },
      9.9333,
      -84.0833
    );
    expect(valid.valid).toBe(true);

    const outOfBounds = validateResolvedCoordinates(
      { latitude: 12.0, longitude: -84.0833 },
      9.9333,
      -84.0833
    );
    expect(outOfBounds).toEqual({ valid: false, reason: "outside_costa_rica_bounds" });

    // ~100 km away inside Costa Rica (San Jose -> Liberia)
    const tooFar = validateResolvedCoordinates(
      { latitude: 10.6346, longitude: -85.4407 },
      9.9333,
      -84.0833,
      50_000
    );
    expect(tooFar.valid).toBe(false);
    if (!tooFar.valid) {
      expect(tooFar.reason).toContain("exceeds_max_station_distance");
    }
  });

  it("produces stable input hashes ignoring case and extra whitespace", () => {
    const a = hashGeocodingInput({
      address: "  200m oeste de  la Iglesia  ",
      importantDetails: "Incendio",
      province: "San Jose",
      canton: "Escazu",
      district: "San Rafael"
    });
    const b = hashGeocodingInput({
      address: "200M OESTE DE LA IGLESIA",
      importantDetails: "INCENDIO",
      province: "SAN JOSE",
      canton: "ESCAZU",
      district: "SAN RAFAEL"
    });
    const c = hashGeocodingInput({
      address: "300m oeste de la Iglesia",
      importantDetails: "Incendio",
      province: "San Jose",
      canton: "Escazu",
      district: "San Rafael"
    });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});

describe("geocoding tools", () => {
  it("queries Photon and maps hits with distanceFromStationMeters", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          features: [
            {
              geometry: { coordinates: [-84.09, 9.935] },
              properties: {
                name: "Ferretería Central",
                osm_key: "shop",
                osm_value: "hardware",
                street: "Avenida 2",
                district: "Carmen",
                city: "San José"
              }
            }
          ]
        }),
        { status: 200 }
      )
    );

    const hits = await searchPhoton({
      baseUrl: "https://photon.emergenciascr.com/",
      query: "Ferretería Central",
      nearLat: 9.9333,
      nearLon: -84.0833,
      stationLatitude: 9.9333,
      stationLongitude: -84.0833,
      fetchFn
    });

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const requestedUrl = String(fetchFn.mock.calls[0]?.[0]);
    const photonHeaders = fetchFn.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(requestedUrl).toContain("https://photon.emergenciascr.com/api?");
    expect(requestedUrl).toContain("limit=5");
    expect(photonHeaders["User-Agent"]).toBe(GEOCODING_USER_AGENT);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      name: "Ferretería Central",
      osmKey: "shop",
      osmValue: "hardware",
      lat: 9.935,
      lon: -84.09
    });
    expect(hits[0]?.distanceFromStationMeters).toBeGreaterThan(500);
    expect(hits[0]?.distanceFromStationMeters).toBeLessThan(1000);
  });

  it("uses strict 2-step Essentials-only field masks for Google Places", async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ places: [{ id: "ChIJ123" }, { id: "ChIJ456" }] }), {
          status: 200
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            location: { latitude: 9.819, longitude: -84.936 },
            formattedAddress: "Paquera, Puntarenas, Costa Rica"
          }),
          { status: 200 }
        )
      );

    const quota = createMemoryDailyQuotaLimiter(2);
    const result = await searchGooglePlace({
      apiKey: "test-key",
      query: "Ferretería Paquera",
      nearLat: 9.82,
      nearLon: -84.93,
      stationLatitude: 9.82,
      stationLongitude: -84.93,
      quota,
      fetchFn
    });

    expect(result.found).toBe(true);
    expect(result.lat).toBe(9.819);
    expect(result.lon).toBe(-84.936);
    expect(result.formattedAddress).toBe("Paquera, Puntarenas, Costa Rica");

    expect(fetchFn).toHaveBeenCalledTimes(2);
    const step1Headers = fetchFn.mock.calls[0]?.[1]?.headers as Record<string, string>;
    const step2Headers = fetchFn.mock.calls[1]?.[1]?.headers as Record<string, string>;
    expect(step1Headers["X-Goog-FieldMask"]).toBe("places.id");
    expect(step1Headers["User-Agent"]).toBe(GEOCODING_USER_AGENT);
    expect(step2Headers["X-Goog-FieldMask"]).toBe("location,formattedAddress");
    expect(step2Headers["User-Agent"]).toBe(GEOCODING_USER_AGENT);
    expect(String(fetchFn.mock.calls[1]?.[0])).toBe(
      "https://places.googleapis.com/v1/places/ChIJ123"
    );
  });

  it("disables Google Places gracefully when key is missing or quota is exhausted", async () => {
    const noKey = await searchGooglePlace({
      query: "Ferretería Paquera",
      nearLat: 9.82,
      nearLon: -84.93,
      stationLatitude: 9.82,
      stationLongitude: -84.93
    });
    expect(noKey.disabled).toBe(true);
    expect(noKey.found).toBe(false);

    const quota = createMemoryDailyQuotaLimiter(0);
    const fetchFn = vi.fn<typeof fetch>();
    const capped = await searchGooglePlace({
      apiKey: "test-key",
      query: "Ferretería Paquera",
      nearLat: 9.82,
      nearLon: -84.93,
      stationLatitude: 9.82,
      stationLongitude: -84.93,
      quota,
      fetchFn
    });
    expect(capped.disabled).toBe(true);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("caps Google Places to 2 calls per incident while Photon and offset remain unlimited", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("places:searchText")) {
        return new Response(JSON.stringify({ places: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ features: [] }), { status: 200 });
    });

    const quota = createMemoryDailyQuotaLimiter(10);
    const { tools, counters } = createGeocodingTools({
      photonBaseUrl: "https://photon.emergenciascr.com",
      googleMapsApiKey: "test-key",
      googleQuota: quota,
      stationLatitude: 9.9333,
      stationLongitude: -84.0833,
      fetchFn
    });

    const ctx = { toolCallId: "t", messages: [] };
    type ExecFn = (input: Record<string, unknown>, options: typeof ctx) => Promise<unknown>;
    const execGoogle = tools.search_google_place!.execute as unknown as ExecFn;
    const execPhoton = tools.search_photon!.execute as unknown as ExecFn;
    const execOffset = tools.apply_offset!.execute as unknown as ExecFn;

    // First 2 Google calls execute
    await execGoogle({ query: "A", nearLat: 9.93, nearLon: -84.08 }, ctx);
    await execGoogle({ query: "B", nearLat: 9.93, nearLon: -84.08 }, ctx);
    // 3rd Google call is blocked by the per-incident cap without hitting fetch
    const third = (await execGoogle({ query: "C", nearLat: 9.93, nearLon: -84.08 }, ctx)) as {
      disabled?: boolean;
    };
    expect(third.disabled).toBe(true);
    expect(counters.googleCalls).toBe(2);

    // Photon and offset can be called freely many times
    for (let i = 0; i < 6; i += 1) {
      await execPhoton({ query: `Q${i}`, nearLat: 9.93, nearLon: -84.08 }, ctx);
      await execOffset({ lat: 9.93, lon: -84.08, northMeters: 100, eastMeters: 0 }, ctx);
    }
    expect(counters.photonCalls).toBe(6);
    expect(counters.offsetCalls).toBe(6);
    // 2 Google calls + 6 Photon calls = 8 total fetch calls
    expect(fetchFn).toHaveBeenCalledTimes(8);
  });
});

describe("agent output parsing & scheduling", () => {
  it("parses raw, fenced, and prose-wrapped JSON agent outputs", () => {
    const sample = {
      latitude: 9.935,
      longitude: -84.087,
      precision: "landmark",
      source: "photon",
      matchedLabel: "Parque Central",
      reasoning: "Matched Parque Central in Photon."
    };

    expect(tryParseAgentOutput(JSON.stringify(sample))).toEqual(sample);
    expect(tryParseAgentOutput(`\`\`\`json\n${JSON.stringify(sample)}\n\`\`\``)).toEqual(sample);
    expect(tryParseAgentOutput(`Here is the result: ${JSON.stringify(sample)} done.`)).toEqual(
      sample
    );
    expect(tryParseAgentOutput("not json")).toBeNull();
  });

  it("distinguishes real SIGAE coordinates from estimated/missing ones", () => {
    expect(
      hasRealSigaeCoordinates({ latitude: "0", longitude: "0", coordinatesSource: null })
    ).toBe(false);
    expect(
      hasRealSigaeCoordinates({
        latitude: "9.935",
        longitude: "-84.087",
        coordinatesSource: "photon"
      })
    ).toBe(false);
    expect(
      hasRealSigaeCoordinates({
        latitude: "9.935",
        longitude: "-84.087",
        coordinatesSource: "google"
      })
    ).toBe(false);
    expect(
      hasRealSigaeCoordinates({
        latitude: "9.935",
        longitude: "-84.087",
        coordinatesSource: "sigae"
      })
    ).toBe(true);
    expect(
      hasRealSigaeCoordinates({
        latitude: "9.935",
        longitude: "-84.087",
        coordinatesSource: null
      })
    ).toBe(true);
  });

  it("schedules geocoding on newly added temporary incidents and address updates", () => {
    const base = {
      incidentId: 1,
      kind: "ok" as const,
      reason: null,
      anomalies: [],
      syncState: {
        incidentId: 1,
        phase: "active" as const,
        nextPollAt: null,
        lastPolledAt: null,
        upstreamClosedAt: null,
        consecutiveFailures: 0,
        notFoundCount: 0,
        emptyUnitsCount: 0,
        lastError: null,
        firstSeenAt: new Date()
      },
      scheduledAt: null,
      startedAt: new Date(),
      polledAt: new Date(),
      deleted: false,
      snapshots: null,
      references: null
    };

    const newTemporary: SyncIncidentOutcome = {
      ...base,
      changes: [
        {
          entity: "incident",
          entityId: 1,
          field: "*",
          kind: "added",
          oldValue: null,
          newValue: {
            latitude: "0",
            longitude: "0",
            coordinatesSource: null,
            address: "200m sur de la escuela"
          }
        }
      ]
    };
    expect(shouldScheduleGeocoding(newTemporary)).toBe(true);

    const newWithRealCoords: SyncIncidentOutcome = {
      ...base,
      changes: [
        {
          entity: "incident",
          entityId: 1,
          field: "*",
          kind: "added",
          oldValue: null,
          newValue: {
            latitude: "9.935",
            longitude: "-84.087",
            coordinatesSource: "sigae",
            address: "200m sur de la escuela"
          }
        }
      ]
    };
    expect(shouldScheduleGeocoding(newWithRealCoords)).toBe(false);

    const addressChanged: SyncIncidentOutcome = {
      ...base,
      changes: [
        {
          entity: "incident",
          entityId: 1,
          field: "address",
          kind: "changed",
          oldValue: "Sin datos",
          newValue: "Contiguo a Ferretería Paquera"
        }
      ]
    };
    expect(shouldScheduleGeocoding(addressChanged)).toBe(true);
  });
});

describe("re-geocoding decision gate", () => {
  it("calls /decisions with predicate question and returns skip/rerun based on probability", async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            answers: [{ type: "predicate", probability: 0.012 }],
            usage: { prompt_tokens: 210 }
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            answers: [{ type: "predicate", probability: 0.96 }],
            usage: { prompt_tokens: 225 }
          }),
          { status: 200 }
        )
      );

    const skip = await shouldRegeocodeWithDecisionModel({
      baseURL: "https://gw.example.com/v1/",
      apiKey: "sk-test",
      model: "openrouter/microsoft/microsoft-decision-1.1",
      input: {
        previousAddress: "De la escuela 200m sur",
        previousImportantDetails: "Serpiente",
        previousMatchedLabel: "Escuela Central",
        previousPrecision: "landmark",
        previousStatus: "applied",
        nextInput: {
          address: "De la escuela 200m sur",
          importantDetails: "Serpiente en el patio"
        }
      },
      fetchFn
    });

    expect(skip.shouldRegeocode).toBe(false);
    expect(skip.probability).toBeCloseTo(0.012);
    expect(skip.promptTokens).toBe(210);

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(String(url)).toBe("https://gw.example.com/v1/decisions");
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-test");
    expect(headers["User-Agent"]).toBe(GEOCODING_USER_AGENT);
    const body = JSON.parse(String(init?.body)) as {
      model: string;
      input: string;
      questions: Array<{ type: string }>;
    };
    expect(body.model).toBe("openrouter/microsoft/microsoft-decision-1.1");
    expect(body.questions[0]?.type).toBe("predicate");

    const rerun = await shouldRegeocodeWithDecisionModel({
      baseURL: "https://gw.example.com/v1",
      apiKey: "sk-test",
      model: "openrouter/microsoft/microsoft-decision-1.1",
      input: {
        previousAddress: "Guácimo centro",
        previousImportantDetails: "Incendio",
        previousMatchedLabel: "Guácimo",
        previousPrecision: "area",
        previousStatus: "applied",
        nextInput: {
          address: "Guácimo centro",
          importantDetails: "Incendio frente a Ferretería El Lagar"
        }
      },
      fetchFn
    });

    expect(rerun.shouldRegeocode).toBe(true);
    expect(rerun.probability).toBeCloseTo(0.96);
    expect(rerun.promptTokens).toBe(225);
  });
});
