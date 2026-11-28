import React from 'react';
import { PartnerPanel, PartnerScreen } from '../../components/dashboard/PartnerWorkspace';

export default function PartnerReviewsScreen() {
  return <PartnerScreen title="Đánh giá từ khách">
    <PartnerPanel heading="Chưa hỗ trợ phản hồi đánh giá" subtitle="Khách vẫn có thể xem và gửi đánh giá từ đơn đã hoàn thành." />
  </PartnerScreen>;
}
