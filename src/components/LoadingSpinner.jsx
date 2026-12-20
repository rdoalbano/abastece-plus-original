import "./LoadingSpinner.css";

function LoadingSpinner() {
  return (
    <div
      className="windows7-loader"
      role="status"
      aria-label="Carregando"
    >
      <span className="windows7-loader__dot"></span>
      <span className="windows7-loader__dot"></span>
      <span className="windows7-loader__dot"></span>
      <span className="windows7-loader__dot"></span>
    </div>
  );
}

export default LoadingSpinner;
