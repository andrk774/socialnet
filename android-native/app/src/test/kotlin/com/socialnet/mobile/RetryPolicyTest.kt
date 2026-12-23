package com.socialnet.mobile

import kotlin.random.Random
import org.junit.Assert.*
import org.junit.Test

class RetryPolicyTest {
 @Test fun offlineMessagesDoNotExpireBecauseOfRetryCount() {
  for(error in listOf(AppError.Network(),AppError.Timeout())) assertTrue(RetryPolicy.Default.shouldRetry(error,100_000))
 }
 @Test fun serverFailuresStopAtConfiguredLimit() {
  val p=RetryPolicy(maxAttemptsForServerErrors=3)
  assertTrue(p.shouldRetry(AppError.Server(503),2));assertFalse(p.shouldRetry(AppError.Server(503),3))
 }
 @Test fun permanentFailuresAreNotRetried() {
  for(e in listOf(AppError.Forbidden,AppError.NotFound(),AppError.Conflict(),AppError.Validation(emptyMap()),AppError.Storage(),AppError.Unknown())) assertFalse(RetryPolicy.Default.shouldRetry(e,0))
 }
 @Test fun jitterStaysWithinBoundsEvenAfterLongOfflinePeriod() {
  val p=RetryPolicy(baseDelayMillis=100,maxDelayMillis=800)
  for(attempt in listOf(0,1,3,100,Int.MAX_VALUE)) repeat(100) { assertTrue(p.delayMillis(attempt,Random(it)) in 100L..800L) }
  assertEquals(100L,p.delayMillis(0))
 }
 @Test fun rateLimitPreservesTheOutboxAndDoesNotCauseBusyRetries() {
  val policy = RetryPolicy.Default
  assertTrue(policy.shouldRetry(AppError.RateLimited(120), Int.MAX_VALUE))
  assertEquals(121000L, policy.retryAt(1000, AppError.RateLimited(120), 20))
  assertEquals(2000L, policy.retryAt(1000, AppError.RateLimited(0), 0))
  assertEquals(Long.MAX_VALUE, policy.retryAt(1000, AppError.RateLimited(Long.MAX_VALUE), 0))
 }
 @Test fun retryAfterHasPriority() { assertEquals(120_000L,RetryPolicy.Default.effectiveDelayMillis(AppError.RateLimited(120),0)) }
 @Test fun negativeRetryAfterFallsBackToPolicy() { assertEquals(1_000L,RetryPolicy.Default.effectiveDelayMillis(AppError.RateLimited(-1),0)) }
 @Test fun retryAfterCannotOverflowToNegativeDelay() { assertEquals(Long.MAX_VALUE,RetryPolicy.Default.effectiveDelayMillis(AppError.RateLimited(Long.MAX_VALUE),0)) }
 @Test fun maximumDelayDoesNotOverflowRandomUpperBound() { assertTrue(RetryPolicy(maxDelayMillis=Long.MAX_VALUE).delayMillis(Int.MAX_VALUE,Random(1))>0) }
 @Test fun invalidConfigurationIsRejected() {
  assertThrows(IllegalArgumentException::class.java){RetryPolicy(maxAttemptsForServerErrors=-1)}
  assertThrows(IllegalArgumentException::class.java){RetryPolicy(multiplier=Double.POSITIVE_INFINITY)}
  assertThrows(IllegalArgumentException::class.java){RetryPolicy(baseDelayMillis=0)}
 }
 @Test fun negativeAttemptsAreRejected() {
  assertThrows(IllegalArgumentException::class.java){RetryPolicy.Default.shouldRetry(AppError.Network(),-1)}
  assertThrows(IllegalArgumentException::class.java){RetryPolicy.Default.effectiveDelayMillis(AppError.RateLimited(1),-1)}
 }
}
