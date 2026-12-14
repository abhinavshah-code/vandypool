import { RIDE_TYPES } from "@/lib/rides";
import { lyftLink, uberLink } from "@/lib/deeplinks";
import { setQuotes } from "../actions";

/** For the booker: open each app, then type in what it quotes. */
export function PriceCheck({
  groupId,
  direction,
  spotId,
  defaultRideType,
  people,
  bags,
}: {
  groupId: string;
  direction: string;
  spotId: string;
  defaultRideType: string;
  people: number;
  bags: number;
}) {
  const fits = RIDE_TYPES.filter((r) => r.seats >= people && r.bags >= bags);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        You&apos;re the booker. Open each app (pickup and drop-off are filled in), look up the price for
        the ride type below, and enter it here.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <a href={uberLink(direction, spotId)} target="_blank" rel="noreferrer" className="btn-secondary">Check Uber</a>
        <a href={lyftLink(direction, spotId)} target="_blank" rel="noreferrer" className="btn-secondary">Check Lyft</a>
      </div>
      <form action={setQuotes} className="flex flex-col gap-3">
        <input type="hidden" name="group_id" value={groupId} />
        <div>
          <label htmlFor="ride_type" className="field-label">Ride type</label>
          <select id="ride_type" name="ride_type" className="field-input" defaultValue={defaultRideType}>
            {fits.map((r) => (
              <option key={r.id} value={r.id}>{r.name} ({r.examples})</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="uber" className="field-label">Uber price</label>
            <input id="uber" name="uber" inputMode="decimal" className="field-input" placeholder="$36.40" />
          </div>
          <div>
            <label htmlFor="lyft" className="field-label">Lyft price</label>
            <input id="lyft" name="lyft" inputMode="decimal" className="field-input" placeholder="$33.90" />
          </div>
        </div>
        <button className="btn-primary">Save prices</button>
      </form>
    </div>
  );
}
