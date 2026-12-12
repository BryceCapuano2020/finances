import { Inbox, Landmark, type LucideIcon, Settings, Target, Wallet } from "lucide-react";
import { buildHash, ROOMS, type Room, type RoomId } from "../lib/hashRoute.ts";
import { useLocation } from "../router.ts";

const ICONS: Record<RoomId, LucideIcon> = {
  spending: Wallet,
  review: Inbox,
  plan: Target,
  wealth: Landmark,
  settings: Settings,
};

const rooms = (ids: RoomId[]): Room[] => ids.map((id) => ROOMS[id]);

export const SIDEBAR_ROOMS = rooms(["spending", "review", "plan", "wealth"]);
export const TAB_ROOMS = rooms(["spending", "plan", "wealth", "review"]);

export const roomIcon = (room: Room): LucideIcon => ICONS[room.id];
export const useRoomHref = (): ((room: Room) => string) => {
  const period = useLocation().params.get("p");
  return (room) =>
    buildHash(room.pages[0]?.path ?? "/", new URLSearchParams(period ? { p: period } : {}));
};
