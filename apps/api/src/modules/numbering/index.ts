import type { PaxModule } from '../../kernel/module';
import { NumberingService } from './application/numbering.service';
import { manifest } from './manifest';
import { numberingSeries } from './migrations/0008_numbering_series';
import { numberingUnitScope } from './migrations/0033_numbering_unit_scope';

export const numberingModule: PaxModule = { manifest, providers: [NumberingService], migrations: { '0008_numbering_series': numberingSeries, '0033_numbering_unit_scope': numberingUnitScope } };
