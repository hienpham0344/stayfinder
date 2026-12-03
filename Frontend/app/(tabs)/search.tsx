import { SearchExperience, LiveSearchExperience } from '../../components/search/SearchExperience';
import { apiEnabled } from '../../services/api';

export default function SearchRoute() { return apiEnabled ? <LiveSearchExperience /> : <SearchExperience />; }
