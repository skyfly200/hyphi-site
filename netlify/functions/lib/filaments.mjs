// The stock switch of each roll of filament (table filament_stock, migration 013). A roll with no row keeps what products/filaments.js says.
import { ROLLS } from '../../../products/filaments.js';

/** { roll: true | false } for every roll that was switched. */
export async function filamentSwitches(db) {
  const rows = await db.query('SELECT roll_id, in_stock FROM filament_stock ORDER BY roll_id');
  return Object.fromEntries(rows.filter((r) => Object.hasOwn(ROLLS, r.roll_id)).map((r) => [r.roll_id, r.in_stock]));
}
/** Switch one. False for a roll that is not in the library. */
export async function setFilament(db, id, inStock) {
  if (!Object.hasOwn(ROLLS, String(id))) return false;
  await db.query(`INSERT INTO filament_stock (roll_id, in_stock) VALUES ($1, $2)
                  ON CONFLICT (roll_id) DO UPDATE SET in_stock = $2, updated_at = now()`, [id, inStock]);
  return true;
}
