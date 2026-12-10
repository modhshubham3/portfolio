import type { Metadata } from "next";
import Room from "@/components/room/Room";

/* The 3D version of the portfolio: Shubham at his desk, city outside the window.
   The text portfolio at / stays the main page; this route links back to it. */
export const metadata: Metadata = {
  title: "Shubham Modh · 3D room",
  description:
    "Step into Shubham Modh's 3D workspace: a .NET developer at his desk on the 7th floor in Ahmedabad. Click the monitor, whiteboard, bookshelf and phone to explore his work.",
};

export default function RoomPage() {
  return <Room />;
}
