/** Fixed colour slot of a series: identity follows the entity, not its rank. */
export type SeriesSlot = 1 | 2 | 3 | 4;

export function seriesColor(slot: SeriesSlot): string {
	return `var(--series-${slot})`;
}

export interface Point {
	/** Epoch milliseconds on time charts, a plain number otherwise. */
	x: number;
	/** null leaves a gap in the line. */
	y: number | null;
}

export interface LineSeries {
	id: string;
	label: string;
	slot: SeriesSlot;
	points: Point[];
	/** Drawn dashed, so it stays visible where it runs on top of another line. */
	dash?: boolean;
}
