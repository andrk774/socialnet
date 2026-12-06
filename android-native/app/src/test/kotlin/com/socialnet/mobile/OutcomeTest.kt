package com.socialnet.mobile
import org.junit.Assert.*
import org.junit.Test

class OutcomeTest {
 @Test fun successfulOperationsCompose() { assertEquals(8,Outcome.Success(3).map{it+1}.flatMap{Outcome.Success(it*2)}.getOrNull()) }
 @Test fun failureDoesNotExecuteNextOperation() {
  val failure=Outcome.Failure(AppError.Forbidden)
  val typed:Outcome<Int> = failure
  val mapped=typed.map<Int,Int>{error("must not run")}.flatMap<Int,Int>{error("must not run")}
  assertSame(failure,mapped);assertSame(AppError.Forbidden,mapped.errorOrNull());assertNull(mapped.getOrNull())
 }
 @Test fun callbacksOnlyReceiveTheirOwnResult() {
  var successes=0;var failures=0
  Outcome.Success(1).onSuccess{successes++}.onFailure{error("unexpected failure")}
  Outcome.Failure(AppError.Forbidden).onSuccess{error("unexpected success")}.onFailure{failures++}
  assertEquals(1,successes);assertEquals(1,failures)
 }
}
