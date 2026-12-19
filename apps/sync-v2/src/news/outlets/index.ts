import { createRssAdapter } from "./rss";
import { createWpRestAdapter } from "./wp-rest";

import type { NewsOutletAdapter } from "../types";
import type { NewsOutlet } from "@emergenciascr/db/schema";

export const OUTLET_ADAPTERS: Record<NewsOutlet, NewsOutletAdapter> = {
  crhoy: createWpRestAdapter({
    outlet: "crhoy",
    endpoint: "https://wordpress.crhoy.com/wp-json/wp/v2/posts",
    minRequestSpacingMs: 2_000,
    defaultLimit: 40
  }),
  teletica: createRssAdapter({
    outlet: "teletica",
    feedUrls: ["https://www.teletica.com/rss/feed/noticias"],
    minRequestSpacingMs: 1_500,
    referer: "https://www.teletica.com/"
  }),
  nacion: createRssAdapter({
    outlet: "nacion",
    feedUrls: ["https://www.nacion.com/arc/outboundfeeds/rss/?outputType=xml&size=60"],
    minRequestSpacingMs: 1_500,
    referer: "https://www.nacion.com/"
  }),
  repretel: createWpRestAdapter({
    outlet: "repretel",
    endpoint: "https://www.repretel.com/wp-json/wp/v2/noticia",
    minRequestSpacingMs: 5_000,
    defaultLimit: 30
  }),
  lateja: createRssAdapter({
    outlet: "lateja",
    feedUrls: ["https://www.lateja.cr/arc/outboundfeeds/rss/?outputType=xml"],
    minRequestSpacingMs: 1_500,
    referer: "https://www.lateja.cr/"
  }),
  diarioextra: createRssAdapter({
    outlet: "diarioextra",
    feedUrls: [
      "https://www.diarioextra.com/feed/",
      "https://www.diarioextra.com/categoria/sucesos/feed/"
    ],
    minRequestSpacingMs: 2_000,
    referer: "https://www.diarioextra.com/"
  }),
  observador: createWpRestAdapter({
    outlet: "observador",
    endpoint: "https://observador.cr/wp-json/wp/v2/posts",
    minRequestSpacingMs: 1_500,
    defaultLimit: 30
  })
};

export function getOutletAdapter(outlet: NewsOutlet): NewsOutletAdapter {
  return OUTLET_ADAPTERS[outlet];
}
