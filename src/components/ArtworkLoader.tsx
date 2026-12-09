import { ScaleLoader } from 'react-spinners';

export default function ArtworkLoader() {
  return <span className="artwork-loader" role="status" aria-label="Loading artwork"><ScaleLoader color="#36d7b7" height={28} width={4} margin={2} /></span>;
}
