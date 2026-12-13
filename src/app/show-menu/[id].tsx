import { ShowMenu } from "@/src/components/show-menu/show-menu";
import type { ShowSheetView } from "@/src/components/show-menu/show-menu-items";
import { useLocalSearchParams } from "expo-router";

/**
 * A show's ⋯ menu, shown as a native sheet — see the root layout. `id` is the
 * TVmaze ID, since the show may not be stored; `name` titles the menu then.
 * `view` opens it on its notes or lists, from a native menu's item.
 */
export default function ShowMenuScreen() {
  const { id, name, view } = useLocalSearchParams<{
    id: string;
    name?: string;
    view?: ShowSheetView;
  }>();
  return (
    <ShowMenu tvmazeId={Number(id)} name={name ?? ""} initialView={view} />
  );
}
