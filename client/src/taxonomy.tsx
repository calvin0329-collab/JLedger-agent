// Live taxonomy access for the UI. Categories and subcategories now
// live in the database (base taxonomy + user-approved additions), so
// every list, picker, filter, and label in the app reads from the
// listCategories action through this provider. While it loads — or if
// it ever fails — the static mirror in lib.ts is the fallback, so the
// UI never breaks or goes blank.

import { createContext, useContext, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import {
  CATEGORY_META,
  categoryColorForName,
  categoriesForType as staticForType,
  categoryLabel as staticLabel,
  categoryMeta,
  subcategoriesForCategory as staticSubs,
  type TxType,
} from "./lib";

export type CategoryInfo =
  ApiResponse<typeof api, "listCategories">["categories"][number];

const TaxonomyContext = createContext<CategoryInfo[] | null>(null);

export function TaxonomyProvider({ children }: { children: ReactNode }) {
  const query = useQuery({
    queryKey: ["categories"],
    queryFn: () => api.listCategories({}),
  });
  return (
    <TaxonomyContext.Provider value={query.data?.categories ?? null}>
      {children}
    </TaxonomyContext.Provider>
  );
}

export type TaxonomyHelpers = {
  ready: boolean;
  categories: CategoryInfo[];
  /** Category infos for one transaction type, in display order. */
  forType: (type: TxType) => CategoryInfo[];
  namesForType: (type: TxType) => string[];
  subsFor: (category: string) => string[];
  metaFor: (category: string) => { color: string; icon: string };
  labelFor: (category: string) => string;
  exists: (category: string) => boolean;
};

export function useTaxonomy(): TaxonomyHelpers {
  const cats = useContext(TaxonomyContext);
  const ready = cats !== null;
  const byName = new Map((cats ?? []).map((c) => [c.name, c]));

  return {
    ready,
    categories: cats ?? [],
    forType: (type) => {
      if (cats) return cats.filter((c) => c.type === type);
      return staticForType(type).map((name) => ({
        name,
        displayName: staticLabel(name),
        icon: categoryMeta(name).icon,
        color: categoryMeta(name).color,
        sort: 0,
        type,
        isSystem: true,
        subcategories: [...staticSubs(name)],
      }));
    },
    namesForType: (type) =>
      cats
        ? cats.filter((c) => c.type === type).map((c) => c.name)
        : [...staticForType(type)],
    subsFor: (category) => {
      const found = byName.get(category);
      if (found) return found.subcategories;
      return [...staticSubs(category)];
    },
    metaFor: (category) => {
      // Spec §3.3 palette wins for known categories so the whole app shares
      // one color set even though older rows stored the previous one;
      // user-created categories keep their stored color/icon.
      const known = CATEGORY_META[category];
      if (known) return { color: known.color, icon: known.icon };
      const found = byName.get(category);
      if (found) {
        // New categories default to the 其他 grey (spec §3.3 rule 4);
        // a color the user picked themselves is kept as stored.
        const color = found.color.toLowerCase().endsWith("8e8e93")
          ? categoryColorForName(category)
          : found.color;
        return { color, icon: found.icon };
      }
      return { color: categoryColorForName(category), icon: "tag" };
    },
    labelFor: (category) => byName.get(category)?.displayName ?? staticLabel(category),
    exists: (category) => (cats ? byName.has(category) : staticForType("expense").includes(category) || staticLabel(category) !== category),
  };
}
