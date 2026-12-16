// Enregistre le loader TypeScript `tsx` (API module.register) avant le chargement des steps .ts.
// L'option Cucumber `loader: ['tsx']` passe par le hook `--loader` déprécié, refusé par tsx ≥ 4 sur Node ≥ 20.6.
import { register } from 'tsx/esm/api';

register();
