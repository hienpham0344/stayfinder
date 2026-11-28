import React from 'react';
import { PartnerPanel, PartnerScreen } from '../../components/dashboard/PartnerWorkspace';

export default function PartnerPromotionsScreen() {
  return <PartnerScreen title="Khuyến mãi và voucher">
    <PartnerPanel heading="Chưa hỗ trợ tạo khuyến mãi" subtitle="Đối tác hiện có thể cập nhật giá theo đêm trong mục Phòng và bảng giá." />
  </PartnerScreen>;
}
