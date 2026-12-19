import { incidentDiscoveryQueue } from "@/queues/incidentDiscovery.queue";
import { incidentGeocodeQueue } from "@/queues/incidentGeocode.queue";
import { incidentPollQueue } from "@/queues/incidentPoll.queue";
import { incidentStoryQueue } from "@/queues/incidentStory.queue";
import { newsFetchQueue } from "@/queues/newsFetch.queue";
import { newsGateQueue } from "@/queues/newsGate.queue";
import { newsMatchQueue } from "@/queues/newsMatch.queue";
import { referenceQueue } from "@/queues/reference.queue";
import { stationsQueue } from "@/queues/stations.queue";
import { vehiclesQueue } from "@/queues/vehicles.queue";

import type { Queue } from "bullmq";

export const allQueues: readonly Queue[] = [
  referenceQueue,
  stationsQueue,
  vehiclesQueue,
  incidentDiscoveryQueue,
  incidentPollQueue,
  incidentGeocodeQueue,
  newsFetchQueue,
  newsGateQueue,
  newsMatchQueue,
  incidentStoryQueue
];
