export type IncidentCardItem = {
  id: number;
  slug: string;
  title: string;
  address: string;
  responsibleStationName: string | null;
  incidentTimestamp: string;
  dispatchedStationsCount: number;
  dispatchedVehiclesCount: number;
  imageUrl: string | null;
};
