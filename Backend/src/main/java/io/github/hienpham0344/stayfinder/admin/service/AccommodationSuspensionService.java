package io.github.hienpham0344.stayfinder.admin.service;

import io.github.hienpham0344.stayfinder.accommodation.entity.Accommodation;
import io.github.hienpham0344.stayfinder.accommodation.repository.AccommodationRepository;
import io.github.hienpham0344.stayfinder.admin.dto.AccommodationSuspensionDtos.*;
import io.github.hienpham0344.stayfinder.admin.repository.AccommodationSuspensionRepository;
import io.github.hienpham0344.stayfinder.audit.service.AuditService;
import io.github.hienpham0344.stayfinder.common.enums.AccommodationStatus;
import io.github.hienpham0344.stayfinder.common.exception.BusinessException;
import io.github.hienpham0344.stayfinder.common.exception.ErrorCode;
import io.github.hienpham0344.stayfinder.management.service.ManagementValidation;
import io.github.hienpham0344.stayfinder.notification.Inbox;
import io.github.hienpham0344.stayfinder.payment.repository.PaymentAnomalyRepository;
import io.github.hienpham0344.stayfinder.payment.service.PaymentExceptionService;
import io.github.hienpham0344.stayfinder.payment.dto.PaymentCaseCommands.CreateRefundCommand;
import io.github.hienpham0344.stayfinder.booking.repository.BookingDetailRepository;
import io.github.hienpham0344.stayfinder.security.CurrentUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import io.github.hienpham0344.stayfinder.booking.service.*;
import io.github.hienpham0344.stayfinder.booking.repository.BookingRepository;
import io.github.hienpham0344.stayfinder.booking.repository.StayRepository;
import io.github.hienpham0344.stayfinder.booking.entity.Booking;
import java.util.*;

@Service
@RequiredArgsConstructor
public class AccommodationSuspensionService {
    private final AccommodationSuspensionRepository suspension;
    private final AccommodationRepository accommodations;
    private final BookingDetailRepository bookingDetails;
    private final BookingRepository bookings;
    private final StayRepository stays;
    private final BookingLifecycleService lifecycle;
    private final StayRefundService stayRefunds;
    private final PaymentAnomalyRepository anomalies;
    private final PaymentExceptionService paymentCases;
    private final SuspensionTransfer transfers;
    private final AuditService audit;
    private final Inbox inbox;
    private final BookingPolicy policy;

    static String key(List<AccommodationSuspensionRepository.DetailRow> rows) {
        return UUID.nameUUIDFromBytes(rows.toString().getBytes(StandardCharsets.UTF_8)).toString();
    }

    @Transactional(readOnly = true)
    public Impact impact(UUID id) {
        var accommodation = row(id);
        var details = suspension.futureDetails(id,policy.today(),policy.now());
        Map<UUID, List<DetailImpact>> grouped = new LinkedHashMap<>();
        Map<UUID, AccommodationSuspensionRepository.DetailRow> first = new HashMap<>();
        for (var detail : details) {
            grouped.computeIfAbsent(detail.bookingId(), ignored -> new ArrayList<>()).add(
                    new DetailImpact(detail.detailId(), detail.checkIn(), detail.checkOut(), detail.subtotal(), detail.netAmount(), detail.guests()));
            first.putIfAbsent(detail.bookingId(), detail);
        }
        List<BookingImpact> bookings = grouped.entrySet().stream().map(entry -> {
            var rows = entry.getValue();
            return new BookingImpact(entry.getKey(), first.get(entry.getKey()).userId(), first.get(entry.getKey()).bookingStatus(),
                    rows, rows.stream().map(DetailImpact::subtotal).reduce(BigDecimal.ZERO, BigDecimal::add),
                    rows.stream().map(DetailImpact::netAmount).reduce(BigDecimal.ZERO, BigDecimal::add));
        }).toList();
        return new Impact(new AccommodationView(accommodation.id(), accommodation.name(), AccommodationStatus.valueOf(accommodation.status().toUpperCase()), accommodation.version()),
                bookings, details.size(), sum(details, true), sum(details, false),key(details));
    }

    @Transactional
    public DecisionResult decide(UUID id, DecisionRequest request) {
        UUID destination=request.replacementAccommodationId();
        boolean move=request.decision()==Decision.TRANSFER;
        if (move != (destination!=null) || id.equals(destination) || request.decision()==null
                || request.reason()==null || request.reason().isBlank()) throw new BusinessException(ErrorCode.VALIDATION_ERROR);
        var properties=new HashMap<UUID,Accommodation>();
        for (UUID property : move ? java.util.stream.Stream.of(id,destination).sorted().toList() : List.of(id)) {
            var entity=accommodations.findForBooking(property)
                    .orElseThrow(() -> new BusinessException(ErrorCode.ACCOMMODATION_NOT_FOUND));
            if (entity.getStatus()!=AccommodationStatus.ACTIVE) throw new BusinessException(ErrorCode.CONCURRENT_UPDATE);
            properties.put(property,entity);
        }
        var source=properties.get(id);
        ManagementValidation.version(request.expectedVersion(),source.getVersion());
        var preview=suspension.futureDetails(id,policy.today(),policy.now());
        var locked=new TreeMap<UUID,Booking>();
        for (var bookingId:preview.stream().map(AccommodationSuspensionRepository.DetailRow::bookingId).distinct().sorted().toList()) {
            locked.put(bookingId,bookings.findForPaymentUpdate(bookingId)
                    .orElseThrow(() -> new BusinessException(ErrorCode.CONCURRENT_UPDATE)));
            if (request.decision()!=Decision.KEEP && stays.changing(bookingId,policy.now()))
                throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        }
        var details=suspension.futureDetails(id,policy.today(),policy.now());
        if (!preview.equals(details) || !key(details).equals(request.impactKey()))
            throw new BusinessException(ErrorCode.CONCURRENT_UPDATE);
        String message="Chỗ nghỉ tạm ngừng bán. Đơn hiện tại được giữ nguyên.";
        String event="suspension:"+id+":"+source.getVersion();
        if (move) {
            var target=properties.get(destination);
            if (!suspension.eligibleHost(target.getPartnerId()) || details.isEmpty())
                throw new BusinessException(ErrorCode.RESOURCE_CONFLICT);
            transfers.transfer(target,details);
            message="Đơn được chuyển đến "+target.getName()+". Giá đã chốt được giữ nguyên.";
            inbox.send(target.getPartnerId(),event+":incoming","Đơn chuyển đến",message,null,null);
        } else if (request.decision()==Decision.CANCEL) {
            for (var booking:locked.values()) cancel(booking,details,request.reason());
            message="Các phòng bị ảnh hưởng đã hủy. Khoản đã thanh toán sẽ được xử lý hoàn tiền.";
        }
        for (var booking:locked.values())
            inbox.send(booking.getUserId(),event+":"+booking.getId(),source.getName(),message,booking.getId(),null);
        if (source.getPartnerId()!=null)
            inbox.send(source.getPartnerId(),event,source.getName(),message,null,null);
        source.setStatus(AccommodationStatus.INACTIVE);
        source.setUpdatedAt(policy.now());
        accommodations.saveAndFlush(source);
        audit.record(CurrentUser.require().id(),"ACCOMMODATION_SUSPENSION_"+request.decision(),"accommodation",id,request.reason().trim());
        return new DecisionResult(request.decision(),id,details.size(),sum(details,true),sum(details,false),source.getStatus());
    }

    private void cancel(Booking booking,List<AccommodationSuspensionRepository.DetailRow> rows,String reason) {
        var lines=bookingDetails.findByBookingId(booking.getId());
        UUID actor=CurrentUser.require().id();
        for (var row:rows) {
            if (!row.bookingId().equals(booking.getId())) continue;
            var line=lines.stream().filter(d->d.getId().equals(row.detailId())).findFirst().orElseThrow();
            if ("confirmed".equals(row.bookingStatus()) && row.netAmount().signum()>0) {
                stayRefunds.request(row.bookingId(),row.detailId(),row.netAmount(),"SUSPENSION");
                var ids=suspension.refundAnomalyIds(row.bookingId(),row.detailId());
                if (ids.isEmpty()) throw new BusinessException(ErrorCode.PAYMENT_CASE_INVALID_STATE);
                for (UUID anomalyId:ids) {
                    var anomaly=anomalies.findById(anomalyId).orElseThrow();
                    paymentCases.createRefund(anomalyId,actor,new CreateRefundCommand(UUID.randomUUID(),anomaly.getVersion(),reason,null));
                }
            }
            line.setStayStatus("CANCELLED");
        }
        if (lines.stream().allMatch(d->"CANCELLED".equals(d.getStayStatus()))) lifecycle.finishSuspension(booking);
        else if ("pending".equals(rows.stream().filter(r->r.bookingId().equals(booking.getId())).findFirst().orElseThrow().bookingStatus()))
            throw new BusinessException(ErrorCode.BOOKING_INVALID_STATE);
        else lifecycle.complete(booking.getId());
    }

    private AccommodationSuspensionRepository.AccommodationRow row(UUID id) {
        try { return suspension.accommodation(id); }
        catch (org.springframework.dao.EmptyResultDataAccessException ex) { throw new BusinessException(ErrorCode.ACCOMMODATION_NOT_FOUND); }
    }

    private static BigDecimal sum(List<AccommodationSuspensionRepository.DetailRow> rows, boolean subtotal) {
        return rows.stream().map(row -> subtotal ? row.subtotal() : row.netAmount()).filter(Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
