"use client";

import { useAuth } from "@/contexts/AuthContexts";
import { db } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { useCallback, useEffect, useState } from "react";
import {
  FaPhoneAlt,
  FaEnvelope,
  FaMapMarkerAlt,
  FaFacebook,
  FaTwitter,
  FaInstagram,
} from "react-icons/fa";

export default function TopBar() {
  const { user } = useAuth() || { user: null };
  const [contactInfo, setContactInfo] = useState<{
    contactMail?: string;
    contactNumber?: string;
    address?: string;
  }>({
    contactMail: "team@trenoops.com",
    address: "California, 93711, USA",
  });

  const fetchContactUs = useCallback(async () => {
    if (!user) return;

    const cacheKey = "rabbit_helpCenter_meta_v1";
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && Date.now() - parsed.ts < 15 * 60 * 1000) {
          setContactInfo(parsed.data);
          return;
        }
      }
    } catch {}

    try {
      const contactUsRef = doc(db, "metadata", "helpCenter");
      const contactUsSnapshot = await getDoc(contactUsRef);

      if (contactUsSnapshot.exists()) {
        const data = {
          contactMail: contactUsSnapshot.data()?.mail || "team@trenoops.com",
          contactNumber: contactUsSnapshot.data()?.phone || "",
          address: contactUsSnapshot.data()?.address || "California, 93711, USA",
        };
        setContactInfo(data);
        try {
          sessionStorage.setItem(
            cacheKey,
            JSON.stringify({ ts: Date.now(), data })
          );
        } catch {}
      }
    } catch (error) {
      console.log(error);
    }
  }, [user]);

  useEffect(() => {
    fetchContactUs();
  }, [fetchContactUs]);

  return (
    <div className="bg-[#F96176] text-white py-2 px-4">
      {/* Flex container to align left and right sections */}
      <div className="flex flex-col sm:flex-row items-center justify-between">
        {/* Left Section: Contact Info */}
        <div className="flex flex-col sm:flex-row items-center sm:space-x-6 space-y-2 sm:space-y-0">
          <div className="flex items-center space-x-2">
            {contactInfo.contactNumber && <FaPhoneAlt />}
            <a href="">
              {contactInfo.contactNumber && (
                <span>{contactInfo.contactNumber}</span>
              )}
            </a>
          </div>
          <div className="flex items-center space-x-2">
            <FaEnvelope />
            <a href="">
              {user === null ? (
                <span>team@trenoops.com</span>
              ) : (
                <span>{contactInfo.contactMail}</span>
              )}
            </a>
          </div>
          <div className="flex items-center space-x-2">
            <FaMapMarkerAlt />
            {user === null ? (
              <span>California, 93711, USA</span>
            ) : (
              <span>{contactInfo.address}</span>
            )}
          </div>
        </div>

        {/* Right Section: Social Links */}
        <div className="flex items-center space-x-4 mt-2 sm:mt-0">
          {/* <Link href="/account/notifications">
            <IoMdNotificationsOutline className="font-semibold text-xl" />
          </Link> */}
          <a
            href="https://facebook.com"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-gray-300"
          >
            <FaFacebook />
          </a>
          <a
            href="https://twitter.com"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-gray-300"
          >
            <FaTwitter />
          </a>
          <a
            href="https://instagram.com"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-gray-300"
          >
            <FaInstagram />
          </a>
        </div>
      </div>
    </div>
  );
}
