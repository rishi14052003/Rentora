import { Link } from 'react-router-dom';
export default function NotFound() {
  return (
    <section className="panel">
      <h1>Page not found</h1>
      <Link to="/">Return to properties</Link>
    </section>
  );
}
