export interface CreatorRef {
  id: string;
  /** Empty when the creator has not chosen a name */
  name: string;
}

export const getCreatorName = (creator: Pick<CreatorRef, "name"> | null | undefined, isZh: boolean) =>
  creator?.name || (isZh ? "旅行创作者" : "Travel creator");

export const getCreatorHref = (creator: Pick<CreatorRef, "id">) => `/creators/${creator.id}`;
