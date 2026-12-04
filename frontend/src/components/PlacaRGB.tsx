/** Ilustração decorativa de uma GPU com duas ventoinhas ARGB. */
export default function PlacaRGB() {
  return (
    <div className="placa-rgb" aria-hidden="true">
      <div className="gpu-vitrine">
        <div className="gpu">
          <span className="gpu-fan"><i /><b /></span>
          <span className="gpu-fan"><i /><b /></span>
        </div>
      </div>
    </div>
  );
}
