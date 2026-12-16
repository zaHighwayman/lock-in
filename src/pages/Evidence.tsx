import { useNavigate } from 'react-router-dom';
import { EVIDENCE } from '../core/evidence';
import { EvidenceList } from '../features/Coach';
import { Card, Page } from '../ui/kit';

export default function EvidencePage() {
  const nav = useNavigate();
  return (
    <Page title="The research" back={() => nav(-1)} sub="What your coach's advice is based on. When studies disagree with popular opinion, the studies win. One person's results are an idea to try, not proof.">
      <Card>
        <EvidenceList list={EVIDENCE} />
      </Card>
    </Page>
  );
}
