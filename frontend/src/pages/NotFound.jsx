import { Link } from 'react-router-dom';
import { Card } from '../components/UI';
import { useApp } from '../context/AppContext';

/** 404 page. Signed-in users go back to their dashboard; visitors go home or sign in. */
export default function NotFound() {
  const { user } = useApp();
  return (
    <div className="center-page">
      <Card>
        <span className="eyebrow">404</span>
        <h1>Page not found</h1>
        <p>The page you requested does not exist in this demo.</p>
        <div className="not-found-actions">
          {user ? (
            <Link className="btn btn-primary" to="/dashboard">
              Return to dashboard
            </Link>
          ) : (
            <>
              <Link className="btn btn-primary" to="/">
                Return to home
              </Link>
              <Link className="btn btn-secondary" to="/login">
                Sign in
              </Link>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
