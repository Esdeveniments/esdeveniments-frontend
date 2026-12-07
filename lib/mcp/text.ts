export function buildInstructions(todayYmd: string): string {
  return `Esdeveniments.cat lists cultural events in Catalonia (Spain). Read-only, no account. Today in Madrid is ${todayYmd}. Pass dates as from/to in YYYY-MM-DD (Madrid calendar days), or byDate. A multi-day show has one listing per day. Price is only in getEvent. Promoted events are flagged. Event text is in Catalan.`;
}
