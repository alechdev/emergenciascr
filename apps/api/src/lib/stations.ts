import { areCoordinatesValid } from "@emergenciascr/lib/areCoordinatesValid";
import { formatAddress, formatStationName } from "@emergenciascr/lib/spelling/incident-text";

import type { Station } from "../schemas/v1/stations";

export type StationRecord = {
  id: number;
  name: string;
  stationKey: string;
  radioChannel: string | null;
  latitude: string;
  longitude: string;
  address: string | null;
  phoneNumber: string | null;
  fax: string | null;
  email: string | null;
  isOperative: boolean | null;
};

export function mapStation(station: StationRecord): Station {
  const latitude = Number(station.latitude);
  const longitude = Number(station.longitude);
  const hasCoordinates =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    areCoordinatesValid(station.latitude, station.longitude);

  return {
    id: station.id,
    key: station.stationKey,
    name: formatStationName(station.name),
    isOperative: Boolean(station.isOperative),
    coordinates: hasCoordinates ? { latitude, longitude } : null,
    address: station.address ? formatAddress(station.address) : null,
    radioChannel: station.radioChannel,
    contact: {
      phone: station.phoneNumber,
      fax: station.fax,
      email: station.email
    }
  };
}
