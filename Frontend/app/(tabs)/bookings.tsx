import { MyBookingsExperience } from '../../components/bookings/MyBookingsExperience';
import { LiveBookingsExperience } from '../../components/bookings/LiveBookingsExperience';
import { apiEnabled } from '../../services/api';

export default function BookingsRoute() { return apiEnabled ? <LiveBookingsExperience /> : <MyBookingsExperience />; }
