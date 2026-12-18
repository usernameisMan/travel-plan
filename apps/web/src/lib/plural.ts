/** English count label: plural(1, "stop") is "1 stop", plural(2, "stop") is "2 stops". */
export const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
