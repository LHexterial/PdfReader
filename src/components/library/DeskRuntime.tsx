import { CacheNotices } from './CacheNotices';
import { ConnectionsHost } from '../layout/ConnectionsHost';
import { IndexerRuntime } from './IndexerRuntime';

export default function DeskRuntime() {
  return <><IndexerRuntime /><CacheNotices /><ConnectionsHost /></>;
}
