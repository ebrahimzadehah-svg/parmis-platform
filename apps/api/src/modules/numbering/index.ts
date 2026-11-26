import type { PaxModule } from '../../kernel/module';
import { NumberingService } from './application/numbering.service';
import { manifest } from './manifest';
import { numberingSeries } from './migrations/0008_numbering_series';

export const numberingModule: PaxModule = { manifest, providers: [NumberingService], migrations: { '0008_numbering_series': numberingSeries } };
