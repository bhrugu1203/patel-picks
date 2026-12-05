import { Link } from 'react-router'
import { Card, Empty } from '../components/ui'

export default function NotFound() {
  return (
    <Card className="mt-10">
      <Empty title="Page not found.">
        That link doesn't go anywhere. <Link className="text-brand" to="/">Back to today's slate</Link>
      </Empty>
    </Card>
  )
}
