import { MongoClient, type Db } from "mongodb";
import { env } from "./env.js";

const client = new MongoClient(env.MONGODB_URI);

let database: Db | null = null;

export const connectAuthDatabase = async (): Promise<Db> => {
  if (database) return database;

  await client.connect();

  database = client.db(env.MONGODB_DB_NAME);

  console.log("Better Auth MongoDB client connected.");

  return database;
};

export const getAuthDatabase = (): Db => {
  if (!database) {
    throw new Error("Better Auth database is not connected.");
  }

  return database;
};

export const closeAuthDatabase = async (): Promise<void> => {
  await client.close();
  database = null;
};
