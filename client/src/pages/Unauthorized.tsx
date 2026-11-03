import { Link } from 'react-router-dom';
export default function Unauthorized() {
  return (
    <section className="panel">
      <h1>Account access required</h1>
      <Link to="/login">Sign in to your workspace</Link>
    </section>
  );
}
