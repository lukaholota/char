export const MAGIC_ITEM_QUANTITY_LIMIT = 99;

export function isStackableMagicItem(item: { itemType: string }): boolean {
  return item.itemType === "POTION" || item.itemType === "SCROLL";
}

export function isMagicItemQuantity(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAGIC_ITEM_QUANTITY_LIMIT;
}

export function describeMagicItemName(name: string, quantity: number): string {
  return quantity > 1 ? `${name} ×${quantity}` : name;
}
