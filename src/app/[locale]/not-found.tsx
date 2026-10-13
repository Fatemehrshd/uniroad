import { NotFoundState } from "@/components/states/NotFoundState";

/** 404 inside a locale — the same screen the university page shows for an unknown slug. */
export default async function LocaleNotFound() {
  return <NotFoundState />;
}
