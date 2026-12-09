import type { Database, Transaction } from "@emergenciascr/db/client";

/** The shared database or an open transaction. */
export type Executor = Database | Transaction;
