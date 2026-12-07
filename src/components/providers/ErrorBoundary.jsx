import React from 'react';
import ErrorScreen from './ErrorScreen';
class ErrorBoundary extends React.Component {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error) {
    // Do not expose stack traces or claim a report was sent when none was sent.
    console.error('Page rendering failed', error);
  }
  handleReset = () => { this.setState({ hasError: false }); };
  render() {
    if (this.state.hasError) return this.props.fallback || <ErrorScreen onRetry={this.handleReset} />;
    return this.props.children;
  }
}
export default ErrorBoundary;
