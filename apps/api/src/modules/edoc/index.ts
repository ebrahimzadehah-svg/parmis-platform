import type { PaxModule } from '../../kernel/module';
import { EdocService } from './application/edoc.service';
import { manifest } from './manifest';
import { edocGateway } from './migrations/0199_edoc_gateway';

/* The gateway of statutory e-documents (ADR-088, ADR-098) */
export const edocModule: PaxModule = { manifest, providers: [EdocService], migrations: { '0199_edoc_gateway': edocGateway } };
