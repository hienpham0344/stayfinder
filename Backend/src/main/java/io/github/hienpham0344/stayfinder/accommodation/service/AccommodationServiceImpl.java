package io.github.hienpham0344.stayfinder.accommodation.service;

import io.github.hienpham0344.stayfinder.accommodation.dto.AccommodationDetailResponse;
import io.github.hienpham0344.stayfinder.accommodation.dto.AccommodationResponse;
import io.github.hienpham0344.stayfinder.accommodation.entity.Accommodation;
import io.github.hienpham0344.stayfinder.accommodation.mapper.AccommodationMapper;
import io.github.hienpham0344.stayfinder.accommodation.repository.AccommodationRepository;
import io.github.hienpham0344.stayfinder.accommodation.repository.AccommodationSnapshotRepository;
import io.github.hienpham0344.stayfinder.common.enums.AccommodationStatus;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.user.entity.User;
import io.github.hienpham0344.stayfinder.user.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;
import java.util.UUID;

@Service
public class AccommodationServiceImpl implements AccommodationService, AccommodationLookup {
    private final AccommodationRepository accommodationRepository;
    private final AccommodationSnapshotRepository accommodationSnapshotRepository;
    private final AccommodationMapper mapper;
    private final AccommodationDetailCache detailCache;
    private final UserRepository userRepository;

    public AccommodationServiceImpl(AccommodationRepository accommodationRepository,
                                     AccommodationSnapshotRepository accommodationSnapshotRepository,
                                     AccommodationMapper mapper, AccommodationDetailCache detailCache) {
        this(accommodationRepository, accommodationSnapshotRepository, mapper, detailCache, null);
    }

    @Autowired
    public AccommodationServiceImpl(AccommodationRepository accommodationRepository,
                                     AccommodationSnapshotRepository accommodationSnapshotRepository,
                                     AccommodationMapper mapper, AccommodationDetailCache detailCache,
                                     UserRepository userRepository) {
        this.accommodationRepository = accommodationRepository;
        this.accommodationSnapshotRepository = accommodationSnapshotRepository;
        this.mapper = mapper;
        this.detailCache = detailCache;
        this.userRepository = userRepository;
    }

    @Override
    @Transactional(readOnly = true)
    public Page<AccommodationResponse> list(Pageable pageable) {
        Page<Accommodation> page = userRepository == null
                ? accommodationRepository.findByStatus(AccommodationStatus.ACTIVE, pageable)
                : accommodationRepository.findPublicByStatus(AccommodationStatus.ACTIVE, pageable);
        return page.map(mapper::toResponse);
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<AccommodationBookingView> findBookingView(UUID accommodationId) {
        Optional<Accommodation> found = userRepository == null
                ? accommodationRepository.findById(accommodationId).filter(this::isPubliclyActive)
                : accommodationRepository.findPublicActiveById(accommodationId);
        return found.map(item -> new AccommodationBookingView(item.getId(), item.getBasePrice(), item.getName(), item.getAddress(), item.getPartnerId()));
    }

    @Override
    @Transactional
    public Optional<AccommodationBookingView> findBookingViewForUpdate(UUID accommodationId) {
        return accommodationRepository.findForBooking(accommodationId)
                .filter(this::isPubliclyActive)
                .map(item -> new AccommodationBookingView(item.getId(), item.getBasePrice(), item.getName(), item.getAddress(), item.getPartnerId()));
    }

    @Override
    @Transactional(readOnly = true)
    public boolean snapshotBelongsToAccommodation(UUID snapshotId, UUID accommodationId) {
        return accommodationSnapshotRepository.existsByIdAndAccommodationId(snapshotId, accommodationId);
    }

    @Override
    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public AccommodationDetailResponse get(UUID id) {
        // The state/version check and cache-miss metadata reads must share one committed snapshot.
        Optional<Accommodation> found = userRepository == null
                ? accommodationRepository.findById(id).filter(this::isPubliclyActive)
                : accommodationRepository.findPublicActiveById(id);
        Accommodation accommodation = found
                .orElseThrow(() -> new BusinessException(ErrorCode.ACCOMMODATION_NOT_FOUND));
        return detailCache.load(accommodation);
    }

    private boolean isPubliclyActive(Accommodation item) {
        if (item == null || item.getStatus() != AccommodationStatus.ACTIVE) return false;
        if (item.getPartnerId() == null || userRepository == null) return true;
        return userRepository.findById(item.getPartnerId()).map(User::isEnabled).orElse(false);
    }
}
