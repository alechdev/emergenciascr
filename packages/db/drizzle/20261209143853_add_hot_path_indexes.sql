DROP INDEX "incidents_latitude_idx";--> statement-breakpoint
CREATE INDEX "dispatched_stations_incident_id_idx" ON "dispatched_stations" USING btree ("incidentId");--> statement-breakpoint
CREATE INDEX "dispatched_stations_station_id_idx" ON "dispatched_stations" USING btree ("stationId");--> statement-breakpoint
CREATE INDEX "dispatched_vehicles_incident_id_idx" ON "dispatched_vehicles" USING btree ("incidentId");--> statement-breakpoint
CREATE INDEX "dispatched_vehicles_station_id_idx" ON "dispatched_vehicles" USING btree ("stationId");--> statement-breakpoint
CREATE INDEX "dispatched_vehicles_vehicle_id_idx" ON "dispatched_vehicles" USING btree ("vehicleId");--> statement-breakpoint
CREATE INDEX "incidents_incident_timestamp_idx" ON "incidents" USING btree ("incidentTimestamp");--> statement-breakpoint
CREATE INDEX "incidents_open_idx" ON "incidents" USING btree ("isOpen") WHERE "incidents"."isOpen" = true;--> statement-breakpoint
CREATE INDEX "incidents_responsible_station_idx" ON "incidents" USING btree ("responsibleStation");--> statement-breakpoint
CREATE INDEX "vehicles_station_id_idx" ON "vehicles" USING btree ("stationId");