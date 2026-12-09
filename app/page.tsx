import { connection } from "next/server";
import Game from "./Game";

export default async function Home() {
  await connection();
  return <Game leaderboardEnabled={Boolean(process.env.DATABASE_URL)} />;
}
