# Reference data for the development seed

These JSON files are public operational reference data extracted from the same
schema the app uses. They are committed so a clean checkout can render stations,
incident types, geography and realistic incident templates without SIGAE.

They do **not** contain real incident rows or addresses. Incident history is
generated synthetically from aggregate distributions.

## Files

| File                         | Contents                                             |
| ---------------------------- | ---------------------------------------------------- |
| `provinces.json`             | 7 provinces                                          |
| `cantons.json`               | 84 cantons                                           |
| `districts.json`             | 500 districts                                        |
| `stations.json`              | 155 fire stations                                    |
| `vehicles.json`              | 427 vehicles                                         |
| `vehicle-disponibility.json` | 16 availability states                               |
| `incident-types.json`        | 605 incident types (tree)                            |
| `district-centroids.json`    | Average incident coordinates per district            |
| `district-weights.json`      | Historical incident count per district               |
| `station-weights.json`       | Historical responsible count per station             |
| `district-stations.json`     | Top responsible stations per district                |
| `station-support.json`       | Common support stations per responsible station      |
| `incident-templates.json`    | Weighted `importantDetails` / type-code combinations |

## Regenerating

Point `psql` at a database with the same schema and repeat the
`json_agg(row_to_json(...))` exports for each table. The weights and templates
come from the real incident history:

- districts and stations are weighted by incident count,
- `district-stations` keeps the top five responsible stations per district,
- `station-support` keeps the top five support stations per responsible station,
- templates keep the top combinations plus the best combination for every
  specific incident code.
