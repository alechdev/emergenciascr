import { z } from "zod";

export const stationNameSchema = z.string().trim().min(1, "Station name is required");

export const stationNameInputSchema = z.object({
  name: stationNameSchema
});

export type StationNameInput = z.input<typeof stationNameInputSchema>;
export type StationNameParams = z.output<typeof stationNameInputSchema>;

export type StationIncident = {
  id: number;
  slug: string;
  importantDetails: string;
  address: string;
  incidentTimestamp: string;
  mapImageUrl: string | null;
  dispatchedStationsCount: number;
  dispatchedVehiclesCount: number;
};
