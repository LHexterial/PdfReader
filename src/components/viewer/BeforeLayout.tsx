import { Component } from 'react';

interface Props { layoutKey: string; capture: () => void }

/** Calls `capture` just before React writes a new layout to the page: hooks have no equivalent. Renders nothing. */
export class BeforeLayout extends Component<Props> {
  override getSnapshotBeforeUpdate(previous: Props) {
    if (previous.layoutKey !== this.props.layoutKey) previous.capture();
    return null;
  }

  override componentDidUpdate() { /* React requires this beside getSnapshotBeforeUpdate. */ }

  override render() { return null; }
}
