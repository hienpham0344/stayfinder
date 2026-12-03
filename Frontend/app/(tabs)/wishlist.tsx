import { WishlistExperience } from '../../components/wishlist/WishlistExperience';
import { ApiWishlist } from '../../components/wishlist/ApiWishlist';
import { apiEnabled } from '../../services/api';

export default function WishlistRoute() { return apiEnabled ? <ApiWishlist /> : <WishlistExperience />; }
