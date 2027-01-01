package io.github.hienpham0344.stayfinder.promotion.service;

import io.github.hienpham0344.stayfinder.common.exception.*;
import io.github.hienpham0344.stayfinder.management.repository.ManagementAccommodationRepository;
import io.github.hienpham0344.stayfinder.management.service.ManagementPages;
import io.github.hienpham0344.stayfinder.promotion.dto.PromotionDtos;
import io.github.hienpham0344.stayfinder.promotion.entity.*;
import io.github.hienpham0344.stayfinder.promotion.repository.*;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import org.springframework.data.domain.Page;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Clock;
import java.time.LocalDate;
import java.util.UUID;

@Service
@PreAuthorize("hasRole('PARTNER')")
public class PartnerPromotionService {
    private final PartnerPromotionRepository promotions;
    private final PromotionUsageRepository usages;
    private final ManagementAccommodationRepository accommodations;
    private final Clock clock;
    public PartnerPromotionService(PartnerPromotionRepository promotions, PromotionUsageRepository usages,
                                   ManagementAccommodationRepository accommodations, Clock clock) {
        this.promotions = promotions; this.usages = usages; this.accommodations = accommodations; this.clock = clock;
    }
    @Transactional(readOnly = true)
    public Page<PromotionDtos.View> list(UUID accommodationId, int page, int size) {
        UUID actor = CurrentUser.require().id();
        if (accommodationId != null) accommodations.findByIdAndPartnerId(accommodationId, actor)
                .orElseThrow(() -> new BusinessException(ErrorCode.ACCOMMODATION_NOT_FOUND));
        Page<PartnerPromotion> result = promotions.findOwned(actor, accommodationId, ManagementPages.of(page, size));
        if (result.isEmpty()) return result.map(this::view);
        java.util.Set<UUID> accommodationIds = result.getContent().stream()
                .map(PartnerPromotion::getAccommodationId).filter(java.util.Objects::nonNull)
                .collect(java.util.stream.Collectors.toSet());
        java.util.Map<UUID, String> namesByAccommodationId = accommodations.findAllById(accommodationIds).stream()
                .collect(java.util.stream.Collectors.toMap(a -> a.getId(), a -> a.getName() == null ? "" : a.getName()));
        java.util.List<UUID> promotionIds = result.getContent().stream().map(PartnerPromotion::getId).toList();
        java.util.Map<UUID, PromotionUsageRepository.UsageSummary> usageByPromotionId = usages
                .summarizeByPromotionIds(promotionIds, clock.instant()).stream()
                .collect(java.util.stream.Collectors.toMap(PromotionUsageRepository.UsageSummary::getPromotionId, s -> s));
        return result.map(p -> {
            PromotionUsageRepository.UsageSummary summary = usageByPromotionId.get(p.getId());
            long used = summary == null || summary.getUsedCount() == null ? 0L : summary.getUsedCount();
            long reserved = summary == null || summary.getReservedCount() == null ? 0L : summary.getReservedCount();
            return new PromotionDtos.View(p.getId(), p.getAccommodationId(),
                    namesByAccommodationId.getOrDefault(p.getAccommodationId(), ""), p.getCode(), p.getTitle(),
                    p.getDiscountPercent(), p.getMinSpend(), p.getUsageLimit(), used, reserved,
                    p.getValidUntil(), p.isActive(), p.getVersion(), p.getCreatedAt());
        });
    }
    @Transactional
    public PromotionDtos.View create(PromotionDtos.Create request) {
        var accommodation = accommodations.lockOwnedForEdit(request.accommodationId(), CurrentUser.require().id())
                .orElseThrow(() -> new BusinessException(ErrorCode.ACCOMMODATION_NOT_FOUND));
        String code = BookingPromotions.normalize(request.code());
        if (!code.matches("[A-Z0-9_-]{3,40}") || request.validUntil().isBefore(LocalDate.ofInstant(clock.instant(), BookingPromotions.ZONE))) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        }
        if (promotions.existsByAccommodationIdAndCode(accommodation.getId(), code)) throw new BusinessException(ErrorCode.DUPLICATE_RESOURCE);
        PartnerPromotion promotion = new PartnerPromotion();
        promotion.setAccommodationId(accommodation.getId()); promotion.setCode(code); promotion.setTitle(request.title().strip());
        promotion.setDiscountPercent(request.discountPercent()); promotion.setMinSpend(request.minSpend());
        promotion.setUsageLimit(request.usageLimit() == null ? 50 : request.usageLimit());
        promotion.setValidUntil(request.validUntil()); promotion.setCreatedAt(clock.instant());
        return view(promotions.saveAndFlush(promotion));
    }
    @Transactional
    public PromotionDtos.View status(UUID id, PromotionDtos.ChangeStatus request) {
        UUID actor = CurrentUser.require().id();
        UUID accommodationId = promotions.findOwnedAccommodationId(id, actor).orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        accommodations.lockOwnedForEdit(accommodationId, actor)
                .orElseThrow(() -> new BusinessException(ErrorCode.ACCOMMODATION_NOT_FOUND));
        PartnerPromotion promotion = promotions.lockById(id).orElseThrow(() -> new BusinessException(ErrorCode.RESOURCE_NOT_FOUND));
        if (promotion.getVersion() != request.version()) throw new BusinessException(ErrorCode.CONCURRENT_UPDATE);
        promotion.setActive(request.active());
        return view(promotions.saveAndFlush(promotion));
    }
    private PromotionDtos.View view(PartnerPromotion p) {
        String name = accommodations.findById(p.getAccommodationId()).map(a -> a.getName()).orElse("");
        return new PromotionDtos.View(p.getId(), p.getAccommodationId(), name, p.getCode(), p.getTitle(), p.getDiscountPercent(),
                p.getMinSpend(), p.getUsageLimit(), usages.countByPromotionIdAndStatus(p.getId(), PromotionUsage.Status.USED),
                usages.countReserved(p.getId(), clock.instant()), p.getValidUntil(), p.isActive(), p.getVersion(), p.getCreatedAt());
    }
}
