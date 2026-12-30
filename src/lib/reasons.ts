import type { ErrorCode, Explanation } from "./types.ts";

const explanations: Record<ErrorCode, Explanation> = {
  invalid_json: {
    title: "The booking could not be read",
    whatHappened:
      "The booking platform sent text that is broken or incomplete, so we could not read the booking. Nothing was sent to the CRM.",
    whatToDo:
      "Sending it again will not help, because the text itself is broken. Ask the team that runs the booking platform to send this booking as a new event.",
  },
  crm_timeout: {
    title: "The CRM took too long to answer",
    whatHappened:
      "We sent the booking, but the CRM did not answer in time. We cannot tell whether it saved the booking.",
    whatToDo:
      "Wait a few minutes, then send it again. This is safe: the CRM recognises a booking it already has and will not save it twice.",
  },
  crm_server_error: {
    title: "The CRM had a problem of its own",
    whatHappened:
      "The CRM received the booking but reported a fault on its side. Nothing suggests that the booking is wrong.",
    whatToDo:
      "Wait a few minutes, then send it again. If it keeps failing, tell the team that runs the CRM.",
  },
  crm_unauthorized: {
    title: "The CRM did not accept our login",
    whatHappened:
      "The CRM refused the booking because it did not accept the login details this app uses. Other bookings may fail for the same reason.",
    whatToDo:
      "Ask the team that runs the CRM to check the login details for this app. Send the booking again once they have fixed it.",
  },
  crm_missing_field: {
    title: "The booking is missing a detail the CRM needs",
    whatHappened:
      "The CRM refused the booking because a required detail, such as the customer's email, is missing.",
    whatToDo:
      "Look for an empty or missing detail in the booking data on this page. Ask the team that runs the booking platform to correct it and send a new event. Sending this one again unchanged will probably fail the same way.",
  },
  crm_unknown_error: {
    title: "The CRM could not be reached or gave an unexpected answer",
    whatHappened:
      "We tried to send the booking, but either we could not connect to the CRM or it gave an answer we do not recognise.",
    whatToDo:
      "Wait a few minutes, then send it again. If it keeps failing, give the event ID on this page to your technical team.",
  },
};

/** Turns an error code into words a support person understands. */
export function explainError(code: ErrorCode): Explanation {
  return explanations[code];
}
